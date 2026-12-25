// Output age is not lookup identity. Keep tags outside the closed native package.
export const variantHeuristicVersion = '1.2.17';

export function tagVariant(bundle, recipe) {
  if (recipe?.musicalVariants?.profile !== 'selected-v1') return;
  const tags = { bsgenVersion: recipe.bsgenVersion, variantHeuristicVersion };
  Object.assign(bundle, tags);
  for (const entry of bundle.packages) Object.assign(entry, tags);
}

export function selectedMetadata(bundle, recipe) {
  if (recipe?.musicalVariants?.profile !== 'selected-v1') return {};
  const selection = recipe.musicalVariants, annotations = bundle.musicalVariants;
  const availability = {}, unavailable = [];
  if (selection.knees) {
    availability.kneeStrikesAvailable = Boolean(annotations?.kneePlans?.length && annotations.kneePlans.every(plan => plan.cues.length >= 1));
    if (!availability.kneeStrikesAvailable) unavailable.push('knee strikes');
  }
  if (selection.mode === 'mixed') {
    availability.modeSwitchesAvailable = (annotations?.plans?.find(plan => plan.variant === 'mixed')?.transitions?.length ?? 0) >= 1;
    if (!availability.modeSwitchesAvailable) unavailable.push('mode switches');
  }
  if (selection.lane !== 'off') {
    availability.laneChangesAvailable = Boolean(annotations?.plans?.find(plan => plan.variant === 'lane-turns')?.transitions?.length);
    if (!availability.laneChangesAvailable) unavailable.push('lane changes');
  }
  return { selectedMusicalProfile: selection, variantHeuristicVersion, ...availability,
    ...(unavailable.length ? { message: unavailable.includes('knee strikes')
      ? `No eligible musical opportunity for ${unavailable.join(', ')}`
      : `Song is too short for ${unavailable.join(', ')}` } : {}) };
}
