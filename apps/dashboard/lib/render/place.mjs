// Placement search (contracts/art-direction.md, 3): code tries positions and size
// steps, throws away any that fails a measurement, and keeps the best of the rest.

export const STEP = 0.88; // one type size down

/** The positions worth trying for these props, the usual one first. */
export function placements(templateId, props) {
  const found = [props];
  if ((templateId === 'photo_hero' || templateId === 'strips') && props.protect) found.push({ ...props, placement: 'top' });
  return found;
}

/** Higher is better: a large subject, and the usual position unless another is clearly better. */
export function scoreOf(measured, candidate) {
  const shown = measured?.hidden?.shown ?? 0;
  return shown * (candidate.placement ? 1 : 1.1) - (measured?.hidden?.subject ?? 0)
    - (measured?.hidden?.backed ? 0.15 : 0) - (candidate.textStep ? 0.02 : 0);
}

/**
 * `load` puts one candidate on the page and returns its measurements. On return
 * the page shows the chosen one. When none is legal, that is the usual one, with
 * its failures.
 */
export async function search(templateId, props, load) {
  const tried = [];
  const attempt = async (candidate) => {
    tried.push({ candidate, measured: await load(candidate) });
  };
  for (const candidate of placements(templateId, props)) await attempt(candidate);
  const legal = () => tried.filter((t) => !t.measured?.failures.length);
  if (!legal().length) {
    // Copy that does not fit steps down a size before the layout is given up.
    for (const candidate of placements(templateId, props)) await attempt({ ...candidate, textStep: STEP });
  }
  const best = legal().sort((a, b) => scoreOf(b.measured, b.candidate) - scoreOf(a.measured, a.candidate))[0] ?? tried[0];
  return best === tried.at(-1) ? best.measured : load(best.candidate);
}
