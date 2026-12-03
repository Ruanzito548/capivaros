"use client";

import { useEffect, useState } from "react";

interface GuildMember {
  name: string;
  slug: string | null;
  level: number | null;
  className: string | null;
  raceName: string | null;
  rank: number;
}

interface GuildRoster {
  guild: string;
  faction: string | null;
  total: number;
  members: GuildMember[];
}

export default function WowTbcPage() {
  const [roster, setRoster] = useState<GuildRoster | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchRoster = async () => {
      try {
        const response = await fetch("/api/roster");
        const data = (await response.json()) as GuildRoster & { error?: string };

        if (!response.ok) {
          throw new Error(data.error || "Não foi possível carregar a guilda.");
        }

        if (!Array.isArray(data.members)) {
          throw new Error("A API da guilda retornou uma lista inválida.");
        }

        setRoster(data);
      } catch (fetchError: unknown) {
        setError(
          fetchError instanceof Error
            ? fetchError.message
            : "Não foi possível carregar a guilda."
        );
      } finally {
        setLoading(false);
      }
    };

    fetchRoster();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-transparent text-red-500 flex items-center justify-center">
        Carregando membros da guilda...
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-transparent text-white flex flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-3xl font-bold text-red-500">
          Não foi possível carregar a guilda
        </h1>
        <p className="max-w-2xl text-gray-300">{error}</p>
        <p className="text-sm text-gray-500">
          Confira as credenciais da API da Blizzard nas variáveis de ambiente.
        </p>
      </div>
    );
  }

  const members = roster?.members ?? [];

  return (
    <div className="min-h-screen bg-transparent text-white py-20 px-6">
      <h1 className="text-5xl font-bold text-center text-red-500 mb-16 drop-shadow-[0_0_15px_rgba(255,0,0,0.8)]">
        {roster?.guild || "WoW Forever"}
      </h1>

      <section>
        <div className="mb-10 text-center">
          <h2 className="text-3xl font-bold text-red-400">
            Membros da Guilda
          </h2>
          <p className="mt-2 text-gray-400">
            {roster?.total ?? members.length} personagens
            {roster?.faction ? ` · ${roster.faction}` : ""}
          </p>
        </div>

        {members.length === 0 ? (
          <p className="text-center text-gray-400">
            Nenhum personagem foi encontrado na guilda.
          </p>
        ) : (
          <div className="max-w-6xl mx-auto grid md:grid-cols-3 gap-10">
            {members.map((member) => (
              <article
                key={member.slug || member.name}
                className="bg-[#141414] border border-red-900 rounded-2xl p-8 text-center shadow-[0_0_20px_rgba(255,0,0,0.2)]"
              >
                <h3 className="text-2xl font-bold text-red-400">
                  {member.name}
                </h3>
                <p className="mt-3 text-gray-300">
                  {member.className || "Classe desconhecida"}
                  {member.raceName ? ` · ${member.raceName}` : ""}
                </p>
                <div className="mt-5 flex justify-center gap-3 text-sm">
                  <span className="rounded-full bg-zinc-800 px-4 py-1 text-gray-200">
                    {member.level === null ? "Nível indisponível" : `Nível ${member.level}`}
                  </span>
                  <span className="rounded-full bg-red-950 px-4 py-1 text-red-200">
                    {member.rank === 0 ? "Líder" : `Rank ${member.rank}`}
                  </span>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
