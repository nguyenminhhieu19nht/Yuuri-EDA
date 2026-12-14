"""Shared constraints for preview, Qwen conditioning, and postflight review."""

import re

from .records import number


def budget(hardware, reference_count=0):
    total = number(hardware.get('vram_total_gb'), 0, 1024)
    free = number(hardware.get('vram_free_gb'), 0, 1024)
    saver = total < 7 if total else hardware.get('tier', 'unknown') in ('saver', 'unknown')
    pressure = free is not None and free < 1.5
    ceiling = 768 if saver else 896 if hardware.get('tier') == 'standard' else 1024
    if saver and (pressure or reference_count >= 2 or (total and total < 5)):
        ceiling = 640
    if saver and reference_count >= 4:
        ceiling = 512
    return {'saver': saver, 'pressure': pressure, 'max_auto_resolution': ceiling,
            'vision_side': ceiling if saver or pressure else 2048,
            'allow_auto_lineart': not pressure and not (saver and reference_count),
            'max_vlm_references': 0 if pressure else 1 if saver else 3}


ROLES = {
    'identity': 'identity details only, never copy clothing, pose or setting',
    'style': 'rendering style only, never copy subject or layout',
    'pose': 'pose only, retain source appearance',
    'structure': 'geometry only, ignore colours and texture',
    'lineart': 'contours only, never render the guide itself',
    'background': 'background only, keep the foreground subject',
    'color': 'colour palette only', 'texture': 'surface texture only',
    'outfit': 'clothing only, keep the wearer', 'object': 'requested object only',
    'reference': 'only the attributes the user requests',
}


def roles(items):
    """Preserve positions, including unknown roles and blank slots."""
    if not isinstance(items, list):
        return []
    result = []
    for item in items[:15]:
        role = item.get('role') if isinstance(item, dict) else item
        name = str(role or '').strip().lower()
        name = {'face': 'identity', 'colour': 'color', 'clothing': 'outfit',
                'edges': 'lineart', 'canny': 'lineart', 'product': 'object'}.get(name, name)
        result.append(name if name in ROLES else 'reference')
    return result


def graph_instructions(prompt):
    """Recover the native editor's per-group mapping when an approval replaces its prompt."""
    if not isinstance(prompt, str):
        return ''
    parts = re.split(r'\n\s*\n', prompt.strip())
    return '\n'.join(part for part in parts[1:] if re.match(
        r'(?:Group G\d+:|Image references:|Image \d+ is |Important constraints:|Do not include:)', part))[:6000]


def mask_region(editable, mode):
    """Return highlighted pixels while treating white as Qwen-editable."""
    import numpy as np
    editable = np.asarray(editable, dtype=bool)
    return ~editable if mode == 'protect' else editable


def conflicts(plan, options):
    """Reject obvious reversals of hard constraints, keeping the original request intact."""
    if not plan:
        return False
    clauses = re.split(r'[.;!\n]|\b(?:but|instead)\b', plan.get('editing_plan', '').casefold())
    targets = []
    if options.get('subject'):
        targets.append(r'(?:face|identity|person)\b')
    if options.get('mode') == 'protect':
        targets.append(r'(?:inside (?:the )?)?(?:protected|painted|tinted|highlighted) (?:region|area|mask|pixels)')
    if options.get('mode') == 'inpaint':
        targets.append(r'(?:pixels |everything )?outside (?:the )?(?:painted )?mask')
    if options.get('mode') == 'outpaint':
        targets.append(r'(?:original (?:image|interior)|interior of the canvas)')
    for clause in clauses:
        for match in re.finditer(r"\b(?:edit|change|replace|modify|swap|repaint|redraw|remove) (?:the |their |source |original |subject's )*", clause):
            if re.search(r"\b(?:never|avoid|not|don't|without)\s*$", clause[:match.start()]):
                continue
            if any(re.match(target, clause[match.end():]) for target in targets):
                return True
    return False


def context(options, *, vision=False):
    rules = []
    mode = options.get('mode')
    if mode == 'protect':
        rules.append('The painted region is protected. Change only the unpainted area. Keep everything inside the protection unchanged.')
    elif mode == 'inpaint':
        rules.append('Edit only inside the mask. Keep all pixels outside it unchanged. Follow natural edges within the mask and blend the seam.')
    elif mode == 'outpaint':
        rules.append('Fill only the new canvas border. Continue perspective, light and texture across the seam. Keep the original interior unchanged.')
    if vision and options.get('overlay') and mode in ('protect', 'inpaint'):
        zone = 'protected, never a target' if mode == 'protect' else 'the editable limit'
        rules.append(f'The translucent brush tint marks {zone}. Ignore its colour when analysing the scene.')
    if options.get('_mask_hint'):
        rules.append(options['_mask_hint'])
    if options.get('background'):
        rules.append(f"Requested background: {options['background']}. Retain foreground edges and contact shadows.")
    if options.get('avoid'):
        rules.append(f"User exclusions: {options['avoid']}.")
    if options.get('subject'):
        rules.append('Lock identity to image 1. Keep facial geometry, distinctive features, product shape, logos and text intact except where explicitly edited. Never blend identities.')
    if options.get('structure'):
        rules.append('Lock pose, silhouette, perspective and framing to image 1 outside the requested change.')
    if options.get('line_guide'):
        rules.append('Use the structural guide for contour placement only. Do not render lines over the result.')
    names = options.get('reference_roles', [])
    if names:
        rules.append('Image 1 is the edit source. Use these Qwen references only for the assigned attributes. Never reproduce tile labels or sheet layout.')
        for slot, name in enumerate(names, 2):
            if name == 'identity' and options.get('subject'):
                meaning = 'corroborate matching features only. Never replace the source identity'
            elif name == 'pose' and options.get('structure'):
                meaning = 'use only details consistent with the locked source pose'
            else:
                meaning = ROLES.get(name, ROLES['reference'])
            rules.append(f'Image {slot}: {meaning}.')
    if options.get('_graph_instructions'):
        rules.append(options['_graph_instructions'])
    locks = []
    if options.get('light_lock'):
        locks.append('existing low-key lighting' if options.get('_dark') else 'existing exposure and shadow direction')
    if options.get('color_lock', True):
        locks.append('palette and white balance')
    if options.get('skin_lock'):
        locks.append('original skin tones if visible')
    if options.get('garment_lock'):
        locks.append('unmentioned clothing and accessories')
    if locks:
        rules.append('Except for changes specifically requested, preserve ' + ', '.join(locks) + '.')
    return '\n'.join(rules)


def local_settings(prompt, options, limits, vietnamese=False):
    small = bool(re.search(r'\b(colou?r|recolou?r|tint|màu|đổi màu|颜色|改色)\b', prompt, re.I))
    mode = options.get('mode')
    large = mode == 'outpaint' or bool(options.get('background'))
    strength = 0.85 if large else 0.45 if small else 0.58 if mode else 0.65
    return {'denoise': strength, 'speed': 'fast' if limits['saver'] or small else 'balanced',
            'resolution': limits['max_auto_resolution'], 'maskRecommended': small and not mode,
            'subject': options.get('subject', False), 'structure': options.get('structure', small),
            'preset': options.get('preset', 'balanced'), 'confidence': 0.35,
            'preserveBackground': not options.get('background'), 'backgroundPrompt': options.get('background', ''),
            'rationale': ('Ước tính cục bộ dựa trên vùng chỉnh sửa và bộ nhớ khả dụng.' if vietnamese else
                          'Local estimate from the edit scope and available memory.')}
