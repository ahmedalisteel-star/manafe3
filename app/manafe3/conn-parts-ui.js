/* Manafe3 file. Copyright 2026 Ahmed Ali. Licensed under the Apache License, Version 2.0 (see LICENSE). (Not part of upstream DetailCraft.) */
/**
 * conn-parts-ui.js — PEB › "Connection parts (F2)…" (F2 batch 1): runs POST /peb/connections for the model's first PEB
 * building (the engine runs the analysis and the connection results) and draws the parts (conn-parts.js) as ONE undo step.
 * Running it again replaces them. NOT FOR ISSUE: the status line says so; the preview of one column is an assembly sheet
 * in Drawings (stamped NOT FOR ISSUE). The menu item's data-m3-state reads running / done / error (the UI smoke test).
 */
import { pebMenuItem } from './peb-menu.js';
import { BANNER, applyConnections, connectionsRequest, requestConnections } from './conn-parts.js';

export function mountConnParts({ model, edit, print }) {
  if (document.querySelector('[data-m3-act="conn-parts"]')) return;
  let busy = false;
  const btn = pebMenuItem('conn-parts', 'Connection parts (F2)…', 'Base plates, knee caps, stiffeners, end plates, holes and bolts from the engine (NOT FOR ISSUE)', async () => {
    if (busy) return;
    let body;
    try { body = connectionsRequest(model().state); } catch (e) { btn.dataset.m3State = 'error'; print('Connection parts: ' + e.message); return; }
    busy = true; btn.dataset.m3State = 'running';
    print('Connection parts: the engine runs the analysis and the connections (about a minute)…');
    try {
      const res = await requestConnections(body);
      let sum = null;
      if (!edit('Connection parts (F2)', (tx) => { sum = applyConnections(tx, res); })) { btn.dataset.m3State = 'error'; return; }
      btn.dataset.m3State = 'done';
      print(`Connection parts (${sum.building}): ${sum.bases} base plates, ${sum.plates} connection plates, ${sum.holes} holes, ${sum.bolts} bolts`
        + (sum.basesSkipped.length ? `; base plates kept as they were: ${sum.basesSkipped.length}` : '') + (sum.missing.length ? `; not in the model: ${sum.missing.join(', ')}` : '')
        + (sum.cleats ? `; ${sum.cleats} cleats made ${[...new Set(res.cleat_sizes.map((r) => r.to.profile))].join(' / ')} for their weld (run Design again for their rows)` : '')
        + '. Drawings now has an assembly sheet for every column and rafter.' + ' ' + BANNER);
    } catch (e) { btn.dataset.m3State = 'error'; print('Connection parts: ' + e.message); }
    finally { busy = false; }
  });
}
