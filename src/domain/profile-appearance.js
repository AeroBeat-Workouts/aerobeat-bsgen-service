import { iconTier, validAvatar } from './appearance.js';
import { ServiceError } from './errors.js';

// Use only the stored athlete for access. Billing still reads the original tier.
/** @param {{tier: string, roles?: readonly string[]}} athlete */
export function effectiveTier({ tier, roles }) {
  return tier === 'free' && Array.isArray(roles) && roles.includes('admin') ? 'paid' : tier;
}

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

// Enrich only rows already visible to this viewer, once per athlete per response.
export async function friendResponse(body, tiers) {
  if (tiers?.getAppearance) {
    const rows = [body.friends, body.incoming, body.outgoing, body.cards, body.week?.rows, body.items]
      .flat().filter(row => row?.athleteId && row.active !== false);
    const appearances = new Map();
    await Promise.all(rows.map(async row => {
      const id = row.athleteId;
      if (!appearances.has(id)) appearances.set(id, tiers.getAppearance(id));
      Object.assign(row, await appearances.get(id));
    }));
  }
  return { status: 200, body };
}

// Never copy the rest of the athlete's preferences onto public rows.
export function publicAppearance(athlete) {
  const { profileIconId, avatar } = athlete?.prefs ?? {};
  const required = iconTier(profileIconId);
  return {
    ...(required === 'free' || (required === 'paid' && premium(effectiveTier(athlete))) ? { profileIconId } : {}),
    ...(validAvatar(avatar) ? { avatar } : {}),
  };
}
