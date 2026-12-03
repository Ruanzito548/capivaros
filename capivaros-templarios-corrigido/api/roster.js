// API Route: /api/roster
// WoW Forever usa o namespace profile-forever-us e NÃO possui realms.

let memoryCache = { timestamp: 0, payload: null };
const CACHE_TTL_MS = 5 * 60 * 1000;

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
  const data = await res.json();
  return data.access_token;
}

function guildSlugFromName(name) {
  // WoW Forever preserva acentos nos slugs. A URL é codificada
  // posteriormente com encodeURIComponent, sem remover diacríticos.
  return String(name || '')
    .normalize('NFC')
    .toLocaleLowerCase('pt-BR')
    .trim()
    .replace(/['’]/g, '')
    .replace(/\s+/g, '-');
}

function fullCharacterName(character) {
  // No Forever o roster retorna nome e sobrenome em propriedades separadas.
  return [character?.name, character?.surname].filter(Boolean).join(' ').trim();
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  const region = (process.env.WOW_REGION || 'us').toLowerCase();
  const namespace = `profile-forever-${region}`;
  const guildName = process.env.WOW_GUILD_NAME || 'Capivaros Templários';
  const guildSlug = process.env.WOW_GUILD_SLUG || guildSlugFromName(guildName);
  const forceRefresh = req.query?.refresh === '1';

  if (!forceRefresh && memoryCache.payload && Date.now() - memoryCache.timestamp < CACHE_TTL_MS) {
    return res.status(200).json({ ...memoryCache.payload, fromCache: true });
  }

  try {
    const token = await getBlizzardToken();
    const headers = { Authorization: `Bearer ${token}` };
    const root = `https://${region}.api.blizzard.com/data/wow/guild/${encodeURIComponent(guildSlug)}`;

    // O Forever não usa realm no endpoint da guilda.
    const [guildRes, rosterRes] = await Promise.all([
      fetch(`${root}?namespace=${namespace}&locale=pt_BR`, { headers }),
      fetch(`${root}/roster?namespace=${namespace}&locale=pt_BR`, { headers })
    ]);

    if (!guildRes.ok) {
      const detail = await guildRes.text();
      throw new Error(`Guilda não encontrada na API Forever (HTTP ${guildRes.status}). ${detail.slice(0, 250)}`);
    }
    if (!rosterRes.ok) {
      const detail = await rosterRes.text();
      throw new Error(`Não foi possível carregar o roster (HTTP ${rosterRes.status}). ${detail.slice(0, 250)}`);
    }

    const guild = await guildRes.json();
    const rosterData = await rosterRes.json();
    const rawMembers = Array.isArray(rosterData.members) ? rosterData.members : [];

    const members = rawMembers.map((entry) => {
      const c = entry.character || {};
      const name = fullCharacterName(c);
      const level = Number.isFinite(Number(c.level)) ? Number(c.level) : null;

      return {
        name: name || c.slug || 'Personagem sem nome',
        slug: c.slug || null,
        level,
        classId: c.playable_class?.id ?? null,
        raceId: c.playable_race?.id ?? null,
        faction: c.faction?.type || guild.faction?.type || null,
        rank: Number.isFinite(Number(entry.rank)) ? Number(entry.rank) : 99,
        // O roster inclui membros abaixo do nível 10, mesmo sem perfil individual.
        found: level !== null && level >= 10,
        realm: '',
        namespace,
        render: null,
        lastLogin: null,
        avgIlvl: null,
        gearScore: null,
        equippedCount: 0,
        specName: null,
        talentSplit: null,
        role: null
      };
    });

    // Líder primeiro; depois rank, nível e nome.
    members.sort((a, b) =>
      a.rank - b.rank ||
      (b.level || 0) - (a.level || 0) ||
      a.name.localeCompare(b.name, 'pt-BR')
    );

    const payload = {
      guild: guild.name || guildName,
      guildSlug,
      faction: guild.faction?.type || null,
      ruleset: guild.ruleset?.name || null,
      rulesetId: guild.ruleset?.id ?? null,
      sourceMode: 'blizzard_forever_auto',
      updatedAt: new Date().toISOString(),
      fromCache: false,
      total: members.length,
      members
    };

    memoryCache = { timestamp: Date.now(), payload };
    return res.status(200).json(payload);
  } catch (err) {
    return res.status(502).json({ error: err.message });
  }
}
