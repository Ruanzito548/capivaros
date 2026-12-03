// API Route: /api/character
// WoW Forever: personagem identificado por nome-sobrenome, sem realm.

async function getBlizzardToken() {
  const clientId = process.env.BLIZZARD_CLIENT_ID;
  const clientSecret = process.env.BLIZZARD_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error('BLIZZARD_CLIENT_ID ou BLIZZARD_CLIENT_SECRET não configurados na Vercel.');
  }

  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const res = await fetch('https://oauth.battle.net/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: 'grant_type=client_credentials'
  });

  if (!res.ok) throw new Error(`Falha ao autenticar na Blizzard (HTTP ${res.status}).`);
  return (await res.json()).access_token;
}

function characterSlug(fullName) {
  // Mantém caracteres acentuados: a API Forever aceita slugs Unicode.
  return encodeURIComponent(
    String(fullName).trim().toLowerCase().replace(/\s+/g, '-')
  );
}

function inferRole(specName = '') {
  const s = specName.toLowerCase();
  if (s.includes('protection') || s.includes('feral') || s.includes('guardian')) return 'TANK';
  if (s.includes('restoration') || s.includes('holy') || s.includes('discipline')) return 'HEALER';
  return 'DPS';
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Método não permitido.' });

  const name = typeof req.query?.name === 'string' ? req.query.name.trim() : '';
  if (!name) return res.status(400).json({ error: 'Nome completo do personagem é obrigatório.' });

  const region = (process.env.WOW_REGION || 'us').toLowerCase();
  const namespace = `profile-forever-${region}`;
  const slug = characterSlug(name);

  try {
    const token = await getBlizzardToken();
    const headers = { Authorization: `Bearer ${token}` };
    const base = `https://${region}.api.blizzard.com/profile/wow/character/${slug}`;
    const profileRes = await fetch(`${base}?namespace=${namespace}&locale=pt_BR`, { headers });

    if (!profileRes.ok) {
      if (profileRes.status === 404) {
        return res.status(404).json({
          error: 'Perfil indisponível. No WoW Forever, personagens abaixo do nível 10, que ainda não deslogaram após atingir o nível 10 ou que desativaram a exibição pública podem retornar 404.'
        });
      }
      const detail = await profileRes.text();
      throw new Error(`Falha ao consultar personagem (HTTP ${profileRes.status}). ${detail.slice(0, 250)}`);
    }

    const profile = await profileRes.json();
    const [equipRes, specRes, statsRes, mediaRes, appRes] = await Promise.all([
      fetch(`${base}/equipment?namespace=${namespace}&locale=pt_BR`, { headers }),
      fetch(`${base}/specializations?namespace=${namespace}&locale=pt_BR`, { headers }),
      fetch(`${base}/statistics?namespace=${namespace}&locale=pt_BR`, { headers }),
      fetch(`${base}/character-media?namespace=${namespace}&locale=pt_BR`, { headers }),
      fetch(`${base}/appearance?namespace=${namespace}&locale=pt_BR`, { headers })
    ]);

    let equipment = [];
    if (equipRes.ok) {
      const equipData = await equipRes.json();
      equipment = await Promise.all((equipData.equipped_items || []).map(async (item) => {
        let iconUrl = item.media?.assets?.find?.((a) => a.key === 'icon')?.value || null;

        // Alguns payloads trazem o href de mídia em vez do asset diretamente.
        const mediaHref = item.media?.key?.href;
        if (!iconUrl && mediaHref) {
          try {
            const mRes = await fetch(mediaHref, { headers });
            if (mRes.ok) {
              const m = await mRes.json();
              iconUrl = m.assets?.find((a) => a.key === 'icon')?.value || null;
            }
          } catch {}
        }

        return {
          slot: item.slot?.type || '',
          slotName: item.slot?.name || '',
          itemId: item.item?.id ?? item.id ?? null,
          name: item.name || item.item?.name || 'Item',
          quality: item.quality?.type || 'COMMON',
          level: item.level?.value ?? item.level ?? null,
          icon: iconUrl
        };
      }));
    }

    let specializations = [];
    if (specRes.ok) {
      const specData = await specRes.json();
      const groups = specData.specialization_groups || [];
      const active = groups.find((g) => g.is_active) || groups[0];

      if (active?.specializations) {
        specializations = active.specializations.map((tree) => ({
          name: tree.specialization_name || tree.specialization?.name || 'Árvore de talentos',
          spentPoints: tree.spent_points || 0,
          talents: (tree.talents || []).map((t) => ({
            rank: t.talent_rank || 1,
            spellId: t.spell_tooltip?.spell?.id || t.spell?.id || null,
            name: t.spell_tooltip?.spell?.name || t.spell?.name || t.name || 'Talento',
            description: t.spell_tooltip?.description || ''
          }))
        }));
      }
    }

    let stats = null;
    if (statsRes.ok) {
      const s = await statsRes.json();
      stats = {
        health: s.health ?? null,
        power: s.power ?? null,
        powerType: s.power_type?.name || 'Mana',
        strength: s.strength?.effective ?? null,
        agility: s.agility?.effective ?? null,
        stamina: s.stamina?.effective ?? null,
        intellect: s.intellect?.effective ?? null,
        spirit: s.spirit?.effective ?? null,
        armor: s.armor?.effective ?? null,
        defense: s.defense?.value ?? null,
        dodge: s.dodge?.value ?? null,
        parry: s.parry?.value ?? null,
        block: s.block?.value ?? null,
        attackPower: s.attack_power ?? null,
        meleeCrit: s.melee_crit?.value ?? null,
        rangedCrit: s.ranged_crit?.value ?? null,
        spellPower: s.spell_power ?? null,
        spellCrit: s.spell_crit?.value ?? null,
        manaRegen: s.mana_regen ?? null
      };
    }

    let render = null;
    if (mediaRes.ok) {
      const media = await mediaRes.json();
      render =
        media.assets?.find((a) => a.key === 'main-raw')?.value ||
        media.assets?.find((a) => a.key === 'main')?.value ||
        media.assets?.find((a) => a.key === 'inset')?.value ||
        null;
    }

    let appearance = null;
    if (appRes.ok) {
      const a = await appRes.json();
      appearance = {
        faceVariation: a.face_variation ?? 0,
        skinColor: a.skin_color ?? 0,
        hairVariation: a.hair_variation ?? 0,
        hairColor: a.hair_color ?? 0,
        featureVariation: a.feature_variation ?? 0
      };
    }

    const mainTree = [...specializations].sort((a, b) => b.spentPoints - a.spentPoints)[0];
    const talentSplit = specializations.length
      ? specializations.map((t) => t.spentPoints).join('/')
      : null;

    return res.status(200).json({
      name: [profile.name, profile.surname].filter(Boolean).join(' ') || name,
      level: profile.level ?? null,
      classId: profile.character_class?.id ?? null,
      raceId: profile.race?.id ?? null,
      gender: profile.gender?.type || 'MALE',
      faction: profile.faction?.type || null,
      lastLogin: profile.last_login_timestamp || null,
      ruleset: profile.ruleset?.name || null,
      render,
      appearance,
      equipment,
      specializations,
      stats,
      specName: mainTree?.name || null,
      talentSplit,
      role: mainTree ? inferRole(mainTree.name) : null,
      avgIlvl: profile.equipped_item_level ?? profile.average_item_level ?? null,
      fetchedAt: new Date().toISOString()
    });
  } catch (err) {
    return res.status(502).json({ error: err.message });
  }
}
