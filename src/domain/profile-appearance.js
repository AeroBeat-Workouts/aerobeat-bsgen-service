import { iconTier, validAvatar } from './appearance.js';
import { ServiceError } from './errors.js';

const premium = tier => tier === 'paid' || tier === 'admin';

export function appearanceUpdate(body, tier) {
  const prefs = {};
  if (Object.hasOwn(body, 'profileIconId')) {
    const required = iconTier(body.profileIconId);
    if (!required) throw new ServiceError('invalid_request', 'Unknown profile icon');
    if (required === 'paid' && !premium(tier)) throw new ServiceError('forbidden_tier', 'This icon requires AeroBeat Premium');
    prefs.profileIconId = body.profileIconId;
  }
  if (Object.hasOwn(body, 'avatar')) {
    if (!validAvatar(body.avatar)) throw new ServiceError('invalid_request', 'Invalid avatar');
    prefs.avatar = body.avatar;
  }
  return prefs;
}

// Never copy the rest of the athlete's preferences onto public rows.
export function publicAppearance(athlete) {
  const { profileIconId, avatar } = athlete?.prefs ?? {};
  const required = iconTier(profileIconId);
  return {
    ...(required === 'free' || (required === 'paid' && premium(athlete.tier)) ? { profileIconId } : {}),
    ...(validAvatar(avatar) ? { avatar } : {}),
  };
}
