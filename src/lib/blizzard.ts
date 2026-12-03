export async function getBlizzardToken() {
  const clientId = process.env.BLIZZARD_CLIENT_ID;
  const clientSecret = process.env.BLIZZARD_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error(
      "Configure BLIZZARD_CLIENT_ID e BLIZZARD_CLIENT_SECRET para consultar a Blizzard."
    );
  }

  const response = await fetch("https://oauth.battle.net/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Falha ao autenticar na Blizzard (HTTP ${response.status}).`);
  }

  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error("A Blizzard não retornou um token de acesso.");
  }

  return data.access_token;
}

export function characterSlug(name: string) {
  return encodeURIComponent(
    name.normalize("NFC").trim().toLocaleLowerCase("pt-BR").replace(/\s+/g, "-")
  );
}

export function inferRole(specName: string | null) {
  const spec = (specName || "").toLocaleLowerCase("pt-BR");
  if (/protection|guardian|tank|proteção|guardião/.test(spec)) return "TANK";
  if (/restoration|holy|discipline|restauração|sagrado|disciplina/.test(spec)) {
    return "HEALER";
  }
  return specName ? "DPS" : null;
}

export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await worker(items[index]);
      }
    })
  );

  return results;
}
