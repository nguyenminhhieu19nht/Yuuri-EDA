"""Offline regression tests. Uses numpy/Pillow and stubs Comfy, HTTP and torch."""
import asyncio
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace as NS
import unittest
from unittest.mock import Mock, patch

import numpy as np
from PIL import Image


class Tensor(np.ndarray):
    def movedim(self, source, dest): return np.moveaxis(self, source, dest)
    def detach(self): return self
    def float(self): return self
    def cpu(self): return self
    def clamp(self, a, b): return self.clip(a, b)
    def numpy(self): return np.asarray(self)
    def unsqueeze(self, dim): return np.expand_dims(self, dim)


class Encoder:
    @classmethod
    def execute(cls, clip, prompt, negative_prompt, vae, resolution, images):
        return prompt, negative_prompt, images


def load_backend():
    name = 'editor_offline_test'
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name('__init__.py'))
    editor = importlib.util.module_from_spec(spec)
    route = lambda path: lambda handler: handler
    server = NS(routes=NS(get=route, post=route), add_on_prompt_handler=Mock())
    web = NS(json_response=lambda data, **kwargs: data)
    modules = {name: editor, 'folder_paths': Mock(), 'server': NS(PromptServer=NS(instance=server)),
               'torch': NS(from_numpy=lambda x: x.view(Tensor)), 'aiohttp': NS(web=web),
               'comfy_api.latest': NS(ComfyExtension=object, io=NS(ComfyNode=object, NodeOutput=tuple)),
               'comfy_execution.utils': NS(get_executing_context=lambda: NS(prompt_id='job')),
               'comfy_extras.nodes_qwen': NS(TextEncodeQwenImage21=Encoder)}
    for key in ('security', 'tools', 'batch', 'knowledge', 'storage'):
        modules[f'{name}.{key}'] = NS(install=Mock(), vram_snapshot=lambda: {'vram_total_gb': 6})
    with patch.dict(sys.modules, modules), patch.dict(os.environ, LCIM_JOURNAL_ENABLED='0'):
        spec.loader.exec_module(editor)
    editor._hardware = lambda: {'vram_total_gb': 6}
    editor._request_json = Mock(side_effect=AssertionError('network disabled'))
    return editor


editor = load_backend()


class Request:
    def __init__(self, body):
        self.raw = json.dumps(body).encode()
        self.content_length = len(self.raw)
        self.content = self

    async def iter_chunked(self, n):
        yield self.raw


class BackendTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        editor.folder_paths.get_input_directory.return_value = temp.name
        self.enterContext(patch.dict(os.environ, LCIM_JOURNAL_ENABLED='1', LCIM_VLM_ENABLED='0',
                                     LCIM_VLM_THINKING='1', LCIM_VLM_MODEL='fake', LCIM_VLM_KEEP_ALIVE='0s',
                                     LCIM_JOURNAL_PATH=str(self.root / 'journal.jsonl')))
        editor._JOURNAL = editor.open_store('LCIM_JOURNAL', 'unused', 102400, 100)
        editor._lcim_reset_ram()
        editor._vlm_retry_after = 0
        editor._request_json.reset_mock()
        Image.new('RGB', (64, 32), 'white').save(self.root / 'source.png')
        self.image = editor._load_input_image('source.png')

    def graph(self, **extra):
        node = {'class_type': 'TextEncodeQwenImage21', 'inputs': {'prompt': 'paint\n\nGroup G1: texture\n\nImage 2 is G1-1.',
                'images.image_1': ['4', 0], 'images.image_2': ['6', 0], 'resolution': 0}}
        data = {'prompt_id': 'job', 'prompt': {'5': node}, 'extra_data': extra}
        return editor._upgrade_prompt(data)

    def test_approval_keeps_groups_and_long_edits(self):
        approved = 'red ' * 700 + 'last instruction'
        request = self.graph(lcim={'user_prompt': 'red'}, lcim_skip_vlm=True, lcim_prompt=approved)
        node = request['prompt']['5']
        self.assertEqual(node['class_type'], 'TextEncodeQwenImage21')
        self.assertIn(approved, node['inputs']['prompt'])
        self.assertIn('Group G1: texture', node['inputs']['prompt'])
        self.assertIn('Image 2 is G1-1.', node['inputs']['prompt'])
        self.assertFalse(editor._configs)

    def test_private_journal_and_analysis(self):
        options = {'no_prompt_log': True, 'background': 'private words', 'user_prompt': 'private words'}
        data = self.graph(lcim=options, lcim_skip_vlm=True, lcim_prompt='private words')
        editor._journal_open((0, 'job', data['prompt'], data['extra_data']))
        editor._journal_execution('job', 'error', error='private words')
        editor._journal_final_prompt('job', 'private words')
        body = {'options': options, 'image': 'source.png', 'prompt': 'private words'}
        result = asyncio.run(editor.mobile_vlm_analyze(Request(body)))
        tuned = asyncio.run(editor.mobile_vlm_autotune(Request(body)))
        self.assertTrue(result['fallback'] and tuned['fallback'])
        self.assertIsNone(result['trace'])
        self.assertIsNone(tuned['trace'])
        self.assertFalse(editor._traces or editor._analysts)
        self.assertNotIn('private words', json.dumps(data['extra_data']))
        self.assertNotIn('private words', (self.root / 'journal.jsonl').read_text())
        editor._request_json.assert_not_called()

    def test_real_mask_polarity(self):
        mask = np.zeros((32, 64), dtype=np.uint8)
        mask[:, 16:] = 255
        Image.fromarray(mask).save(self.root / 'mask.png')
        options = {'mode': 'protect', '_mask_image': 'mask.png'}
        preview = editor._mask_preview(self.image, options)
        self.assertIn('Protected coverage: 25.0%', options['_mask_hint'])
        self.assertIn('never a target', editor._context_hint(options))
        self.assertTrue(np.all(preview[:, :, 16:] == self.image[:, :, 16:]))
        self.assertFalse(np.array_equal(preview, self.image))
        options['mode'] = 'inpaint'
        editor._mask_preview(self.image, options)
        self.assertIn('Editable coverage: 75.0%', options['_mask_hint'])

    def test_reject_reversed_protect_plan(self):
        os.environ['LCIM_VLM_ENABLED'] = '1'
        with patch.object(editor, '_chat_message', return_value={'content': '{"editing_plan":"Repaint the protected region"}'}):
            plan, trace = editor._ask_vlm(self.image, 'change sky', 10, 'job', {'mode': 'protect', 'thinking': False})
        self.assertTrue(plan['fallback'])
        self.assertEqual(trace['model'], 'local')
        self.assertFalse(editor.edit_policy.conflicts({'editing_plan': 'Do not change the protected region.'}, {'mode': 'protect'}))

    def test_failure_preserves_request_and_roles(self):
        options = {'reference_roles': ['identity'], 'subject': True, 'color_lock': False,
                   'mode': 'protect', 'user_prompt': 'make the sky green', 'light_lock': True}
        node = self.graph(lcim=options)['prompt']['5']
        prompt, negative, images = editor.LcimSmartQwenImage21.execute(None, node['inputs']['prompt'], 'avoid',
            images={'image_2': self.image, 'image_1': self.image}, lcim_job=node['inputs']['lcim_job'])
        self.assertIn('make the sky green', prompt)
        self.assertIn('Never replace the source identity', prompt)
        self.assertIn('unpainted', prompt)
        self.assertNotIn('palette', prompt)
        self.assertNotIn('low-key', prompt)
        self.assertEqual((negative, len(images)), ('avoid', 2))
        editor._request_json.assert_not_called()

    def test_saver_tuning_and_lineart(self):
        limits = editor.edit_policy.budget({'vram_total_gb': 6, 'vram_free_gb': 1})
        tuned = editor._parse_autotune('{"resolution":1024,"speed":"balanced","subject":false,'
            '"preserveBackground":false,"backgroundPrompt":"beach"}', 'replace hat', {'subject': True}, limits)
        self.assertEqual((tuned['resolution'], tuned['speed'], tuned['subject']), (640, 'fast', True))
        self.assertFalse(tuned['backgroundPrompt'])
        self.assertFalse(editor._can_add_lineart({'image_1': self.image}, 768, {'line_guide': True}))
        self.assertFalse(editor._can_add_lineart({'image_1': self.image}, 0))

    def test_malformed_critic_and_reference_opt_in(self):
        os.environ['LCIM_VLM_ENABLED'] = '1'
        replies = [{'content': text} for text in ('{"target":"hat"}', '{"editing_plan":"Repaint the hat"}', 'bad')]
        with patch.object(editor, '_chat_message', side_effect=replies) as chat:
            options = {'reference_roles': ['style'], '_references': [self.image]}
            plan, trace = editor._ask_vlm(self.image, 'paint hat', 10, 'job', options)
            self.assertEqual(plan['editing_plan'], 'Repaint the hat')
            self.assertEqual(trace['references_seen'], 0)
            self.assertTrue(all(call.args[-1] == '0s' for call in chat.call_args_list))
        options['share_references'] = True
        self.assertEqual(len(editor._planning_images(self.image, options, editor._budget(options))), 2)

    def test_review_no_false_pass(self):
        local = editor._review_vlm(self.image, self.image, 'new hat', {}, {})
        self.assertTrue(local['fallback'])
        self.assertIsNone(local['score'])
        os.environ['LCIM_VLM_ENABLED'] = '1'
        with patch.object(editor, '_chat_message', return_value={'content': '{"verdict":"pass"}'}) as chat:
            review = editor._review_vlm(self.image, self.image, 'new hat', {'thinking': False}, {})
        self.assertEqual(chat.call_count, 1)
        self.assertEqual(review['verdict'], 'warn')
        self.assertEqual(review['issues'][0]['category'], 'prompt_ignored')

    def test_offline_remote_fallback(self):
        os.environ.update(LCIM_VLM_ENABLED='1', LCIM_VLM_BASE_URL='https://remote.invalid/v1')
        options = editor._clean_options({'offline_mode': True})
        plan, trace = editor._ask_vlm(self.image, 'new hat', 10, 'job', options)
        self.assertTrue(plan['fallback'])
        self.assertEqual(trace['model'], 'local')
        editor._request_json.assert_not_called()

    def test_secondary_reference_budget_preserves_prepared_source(self):
        images = {'image_2': np.zeros((1, 512, 1024, 3)).view(Tensor), 'image_1': self.image}
        resize = Mock(return_value=np.zeros((1, 3, 384, 768)).view(Tensor))
        with patch.object(editor.torch, 'nn', NS(functional=NS(interpolate=resize)), create=True):
            editor._bound_prepared_refs(images, {'reference_roles': ['style']})
        self.assertIs(images['image_1'], self.image)
        self.assertEqual(resize.call_args.kwargs['size'], (384, 768))
        self.assertEqual(images['image_2'].shape, (1, 384, 768, 3))


if __name__ == '__main__':
    unittest.main()
