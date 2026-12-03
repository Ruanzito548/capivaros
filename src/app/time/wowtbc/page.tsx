"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { matchTalentTrees } from "@/lib/talent-tree";
import type { itemTooltipDetails } from "@/lib/item-attributes";

interface GuildMember {
  name: string;
  slug: string | null;
  level: number | null;
  classId: number | null;
  className: string | null;
  raceId: number | null;
  raceName: string | null;
  faction: string | null;
  rank: number;
  found: boolean;
  render: string | null;
  lastLogin: number | null;
  avgIlvl: number | null;
  gearScore: number | null;
  specName: string | null;
  talentSplit: string | null;
  role: string | null;
  professions: Array<{ name: string; skill: number | null }>;
}

interface GuildRoster {
  guild: string;
  guildSlug: string;
  faction: string | null;
  region: string;
  ruleset: string | null;
  updatedAt: string;
  total: number;
  members: GuildMember[];
}

interface CharacterEquipment {
  slot: string;
  slotName: string;
  itemId: number | null;
  name: string;
  quality: string;
  level: number | null;
  icon: string | null;
  attributes: string[];
  attributeColors?: (string | null)[];
  tooltipDetails?: ReturnType<typeof itemTooltipDetails>;
}

interface CharacterTalent {
  rank: number;
  spellId: number | null;
  name: string;
  description: string;
}

interface CharacterSpecialization {
  name: string;
  spentPoints: number;
  talents: CharacterTalent[];
}

interface CharacterStats {
  health: number | null;
  power: number | null;
  powerType: string;
  strength: number | null;
  agility: number | null;
  stamina: number | null;
  intellect: number | null;
  spirit: number | null;
  armor: number | null;
  defense: number | null;
  dodge: number | null;
  parry: number | null;
  block: number | null;
  attackPower: number | null;
  meleeCrit: number | null;
  rangedCrit: number | null;
  spellPower: number | null;
  spellCrit: number | null;
  manaRegen: number | null;
}

interface CharacterProfile {
  name: string;
  level: number | null;
  ruleset: string | null;
  classId: number | null;
  raceId: number | null;
  lastLogin: number | null;
  render: string | null;
  equipment: CharacterEquipment[];
  specializations: CharacterSpecialization[];
  talentTrees: ReturnType<typeof matchTalentTrees>;
  stats: CharacterStats | null;
  specName: string | null;
  talentSplit: string | null;
  role: string | null;
  avgIlvl: number | null;
  gearScore: number | null;
  warnings: string[];
  error?: string;
}

type CharacterTalentTree = NonNullable<CharacterProfile["talentTrees"]>[number];

const CLASS_INFO: Record<number, { name: string; color: string; icon: string }> = {
  1: { name: "Guerreiro", color: "#C79C6E", icon: "⚔️" },
  2: { name: "Paladino", color: "#F58CBA", icon: "🛡️" },
  3: { name: "Caçador", color: "#ABD473", icon: "🏹" },
  4: { name: "Ladino", color: "#FFF569", icon: "🗡️" },
  5: { name: "Sacerdote", color: "#FFFFFF", icon: "✨" },
  7: { name: "Xamã", color: "#0070DE", icon: "⚡" },
  8: { name: "Mago", color: "#69CCF0", icon: "❄️" },
  9: { name: "Bruxo", color: "#9482C9", icon: "💀" },
  11: { name: "Druida", color: "#FF7D0A", icon: "🐾" },
};

const GUILD_RANKS: Record<number, string> = {
  0: "MESTRE DA GUILDA",
  1: "OFICIAL",
  2: "VETERANO",
  3: "TEMPLÁRIO",
  4: "INICIADO",
};

const EQUIPMENT_SLOTS = [
  ["HEAD", "Cabeça"],
  ["NECK", "Pescoço"],
  ["SHOULDER", "Ombros"],
  ["BACK", "Costas"],
  ["CHEST", "Peito"],
  ["SHIRT", "Camisa"],
  ["TABARD", "Tabardo"],
  ["WRIST", "Pulsos"],
  ["HANDS", "Mãos"],
  ["WAIST", "Cintura"],
  ["LEGS", "Pernas"],
  ["FEET", "Pés"],
  ["FINGER_1", "Anel 1"],
  ["FINGER_2", "Anel 2"],
  ["TRINKET_1", "Berloque 1"],
  ["TRINKET_2", "Berloque 2"],
  ["MAIN_HAND", "Mão principal"],
  ["OFF_HAND", "Mão secundária"],
  ["RANGED", "À distância"],
] as const;

const QUALITY_STYLES: Record<string, string> = {
  POOR: "border-stone-600 text-stone-400",
  COMMON: "border-stone-500 text-white",
  UNCOMMON: "border-green-500 text-green-400",
  RARE: "border-blue-500 text-blue-400",
  EPIC: "border-purple-500 text-purple-400",
  LEGENDARY: "border-orange-500 text-orange-400",
};

type ModalTab = "equipment" | "talents" | "stats";

function timeAgo(timestamp: number | null) {
  if (!timestamp) return "Último acesso indisponível";
  const hours = Math.max(
    1,
    Math.floor((Date.now() - timestamp) / (1000 * 60 * 60))
  );
  return hours < 24
    ? `visto há ${hours}h`
    : `visto há ${Math.floor(hours / 24)}d`;
}

function formatStat(value: number | null, suffix = "") {
  if (value === null) return "—";
  const formatted =
    Number.isInteger(value) ? String(value) : value.toFixed(2);
  return `${formatted}${suffix}`;
}

export default function WowTbcPage() {
  const [roster, setRoster] = useState<GuildRoster | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedClass, setSelectedClass] = useState("all");
  const [selectedProfession, setSelectedProfession] = useState("all");
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [detail, setDetail] = useState<CharacterProfile | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailRetry, setDetailRetry] = useState(0);
  const [activeTab, setActiveTab] = useState<ModalTab>("equipment");

  const loadRoster = useCallback(async (force = false) => {
    if (force) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const response = await fetch(force ? "/api/roster?refresh=1" : "/api/roster", {
        cache: "no-store",
      });
      const data = (await response.json()) as GuildRoster & { error?: string };

      if (!response.ok) {
        throw new Error(data.error || "Não foi possível carregar o roster.");
      }
      if (!Array.isArray(data.members)) {
        throw new Error("A API da guilda retornou uma lista inválida.");
      }

      setRoster(data);
    } catch (fetchError: unknown) {
      setError(
        fetchError instanceof Error
          ? fetchError.message
          : "Não foi possível carregar o roster."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  useEffect(() => {
    if (!selectedName) return;
    const controller = new AbortController();

    const loadCharacter = async () => {
      setDetail(null);
      setDetailError(null);
      setDetailLoading(true);
      setActiveTab("equipment");

      try {
        const response = await fetch(
          `/api/character?name=${encodeURIComponent(selectedName)}`,
          { signal: controller.signal, cache: "no-store" }
        );
        const data = (await response.json()) as CharacterProfile;
        if (!response.ok) {
          throw new Error(data.error || "Não foi possível carregar o personagem.");
        }

        setDetail(data);
        setRoster((current) =>
          current
            ? {
                ...current,
                members: current.members.map((member) =>
                  member.name === selectedName
                    ? {
                        ...member,
                        render: data.render,
                        lastLogin: data.lastLogin,
                        avgIlvl: data.avgIlvl,
                        gearScore: data.gearScore,
                        specName: data.specName,
                        talentSplit: data.talentSplit,
                        role: data.role,
                      }
                    : member
                ),
              }
            : current
        );
      } catch (fetchError: unknown) {
        if (controller.signal.aborted) return;
        setDetailError(
          fetchError instanceof Error
            ? fetchError.message
            : "Não foi possível carregar o personagem."
        );
      } finally {
        if (!controller.signal.aborted) setDetailLoading(false);
      }
    };

    void loadCharacter();
    return () => controller.abort();
  }, [selectedName, detailRetry]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedName(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const classCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const member of roster?.members ?? []) {
      if (member.classId !== null) {
        counts.set(member.classId, (counts.get(member.classId) || 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [roster]);

  const professionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const member of roster?.members ?? []) {
      for (const profession of member.professions ?? []) {
        counts.set(profession.name, (counts.get(profession.name) || 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [roster]);

  const filteredMembers = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase("pt-BR");
    return (roster?.members ?? []).filter((member) => {
      const matchesName = member.name
        .toLocaleLowerCase("pt-BR")
        .includes(normalizedSearch);
      const matchesClass =
        selectedClass === "all" || String(member.classId) === selectedClass;
      const matchesProfession =
        selectedProfession === "all" ||
        (member.professions ?? []).some((p) => p.name === selectedProfession);
      return matchesName && matchesClass && matchesProfession;
    });
  }, [roster, search, selectedClass, selectedProfession]);

  const activeCount = (roster?.members ?? []).filter((member) => member.found).length;
  const lowLevelCount = (roster?.total ?? 0) - activeCount;
  const leader =
    roster?.members.find((member) => member.rank === 0) ?? roster?.members[0];
  const selectedMember =
    roster?.members.find((member) => member.name === selectedName) ?? null;

  if (loading && !roster) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center text-sm text-stone-400">
        Sincronizando personagens com a Blizzard...
      </div>
    );
  }

  if (!roster && error) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="font-semibold text-red-400">Não foi possível carregar o roster</p>
        <p className="max-w-2xl text-sm text-stone-300">{error}</p>
        <button
          type="button"
          onClick={() => void loadRoster(true)}
          className="rounded-lg border border-red-700 bg-red-900/70 px-4 py-2 text-sm text-white hover:bg-red-800"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b090a] bg-[radial-gradient(ellipse_at_50%_-10%,rgba(153,27,27,0.38),transparent_60%),linear-gradient(180deg,#160b0c_0%,#0b090a_35%)] text-[#f3ede8]">
      <header className="sticky top-28 z-20 border-b border-red-950/60 bg-black/70 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-500/40 bg-red-950 text-amber-400">
              ⚔
            </span>
            <span className="font-bold tracking-wide text-amber-400">
              {roster?.guild}
            </span>
          </div>
          <p className="text-xs text-stone-400">
            {roster?.updatedAt
              ? `Atualizado às ${new Date(roster.updatedAt).toLocaleTimeString("pt-BR", {
                  hour: "2-digit",
                  minute: "2-digit",
                })} · ${roster.total} na guilda`
              : "Roster automático"}
          </p>
          <div className="flex items-center gap-2">
            <a
              href={`https://worldofwarcraft.blizzard.com/pt-br/forever/${roster?.region || "us"}/armory/guild/${encodeURIComponent(roster?.guildSlug || "")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-stone-700 px-3 py-1.5 text-xs text-stone-300 transition hover:border-amber-500/50 hover:text-amber-300"
            >
              Armory ↗
            </a>
            <button
              type="button"
              onClick={() => void loadRoster(true)}
              disabled={refreshing}
              className="rounded-lg border border-red-600/50 bg-red-800/85 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-60"
            >
              {refreshing ? "Sincronizando..." : "↻ Atualizar"}
            </button>
          </div>
        </div>
      </header>

      <section className="px-4 pb-7 pt-9 text-center">
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.25em] text-red-400/90">
          — {roster?.faction || "GUILDA"} · WOW FOREVER · {(roster?.region || "US").toUpperCase()} {roster?.ruleset ? `· ${roster.ruleset}` : ""}
        </p>
        <h1 className="text-3xl font-black tracking-wide text-amber-400 drop-shadow-[0_4px_20px_rgba(245,158,11,0.2)] md:text-5xl">
          {roster?.guild}
        </h1>
        <p className="mt-2 text-sm text-stone-400">
          Personagens, equipamentos, talentos e progresso da guilda.
        </p>
      </section>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-16">
        {error && (
          <div className="mb-5 rounded-xl border border-red-800/70 bg-red-950/50 p-4 text-sm text-red-200">
            A atualização falhou: {error}. Os dados anteriores continuam visíveis.
          </div>
        )}

        <section className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          <SummaryPanel title="CLÃ">
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-3xl font-extrabold text-white">{activeCount}</span>
              <span className="text-sm text-stone-400">de {roster?.total ?? 0}</span>
            </div>
            <p className="mt-1 text-xs italic text-stone-500">
              {lowLevelCount} abaixo do nível 10 ou sem perfil público
            </p>
          </SummaryPanel>

          <SummaryPanel title="COMPOSIÇÃO">
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm font-bold">
              {classCounts.map(([classId, count]) => {
                const info = CLASS_INFO[classId];
                return (
                  <span key={classId} style={{ color: info?.color || "#a8a29e" }}>
                    {info?.icon || "⚔️"} {count}{" "}
                    <span className="text-[10px] font-normal text-stone-400">
                      {info?.name || "OUTRA"}
                    </span>
                  </span>
                );
              })}
              {classCounts.length === 0 && (
                <span className="text-xs font-normal text-stone-500">
                  Classes indisponíveis
                </span>
              )}
            </div>
          </SummaryPanel>

          <SummaryPanel title="👑 LÍDER DA GUILDA">
            <p className="mt-1 truncate text-xl font-black text-amber-400">
              {leader?.name || "—"}
            </p>
            <p className="mt-1 text-xs text-stone-400">
              {leader
                ? `nível ${leader.level ?? "—"} · ${GUILD_RANKS[leader.rank] || `Posto ${leader.rank}`}`
                : "Sem personagens no roster"}
            </p>
          </SummaryPanel>
        </section>

        <section className="mb-4 flex flex-col items-center justify-between gap-3 sm:flex-row">
          <label className="relative w-full sm:w-80">
            <span className="absolute left-3.5 top-2.5 text-sm text-stone-500">⌕</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar personagem"
              className="w-full rounded-xl border border-stone-800 bg-stone-950/90 py-2 pl-9 pr-4 text-sm text-white placeholder-stone-500 outline-none focus:border-amber-500/60"
            />
          </label>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <select
              value={selectedClass}
              onChange={(event) => setSelectedClass(event.target.value)}
              aria-label="Filtrar por classe"
              className="rounded-xl border border-stone-800 bg-stone-950/90 px-3 py-2 text-sm text-white outline-none focus:border-amber-500/60"
            >
              <option value="all">Todas as classes ({roster?.members.length ?? 0})</option>
              {classCounts.map(([classId, count]) => (
                <option key={classId} value={String(classId)}>
                  {CLASS_INFO[classId]?.name || "Outra"} ({count})
                </option>
              ))}
            </select>
            <select
              value={selectedProfession}
              onChange={(event) => setSelectedProfession(event.target.value)}
              aria-label="Filtrar por profissão"
              className="rounded-xl border border-stone-800 bg-stone-950/90 px-3 py-2 text-sm text-white outline-none focus:border-amber-500/60"
            >
              <option value="all">Todas as profissões</option>
              {professionCounts.map(([name, count]) => (
                <option key={name} value={name}>
                  {name} ({count})
                </option>
              ))}
            </select>
            <p className="text-xs text-stone-400">{filteredMembers.length} na lista</p>
          </div>
        </section>

        <div className="mb-4" />

        <div className="mb-6 text-center">
          <h2 className="text-xs font-bold uppercase tracking-[0.25em] text-stone-400">
            PLACAR DO CLÃ
          </h2>
        </div>

        {filteredMembers.length === 0 ? (
          <div className="panel-box rounded-xl border border-red-950/50 bg-[#140f10]/90 p-8 text-center text-sm text-stone-400">
            {roster?.members.length
              ? "Nenhum guerreiro encontrado com esses filtros."
              : "Nenhum personagem foi encontrado na guilda."}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {filteredMembers.map((member) => {
              const info = CLASS_INFO[member.classId || 0];
              const position =
                (roster?.members.findIndex((entry) => entry.name === member.name) ??
                  -1) + 1;
              return (
                <button
                  type="button"
                  key={member.slug || member.name}
                  onClick={() => setSelectedName(member.name)}
                  className={`group overflow-hidden rounded-xl border bg-gradient-to-b from-[#1c1415] to-[#0f0b0c] text-left transition duration-200 hover:-translate-y-1 hover:border-amber-500 hover:shadow-[0_14px_34px_rgba(185,28,28,0.25)] ${
                    member.rank === 0
                      ? "border-amber-500/70 shadow-[0_0_25px_rgba(245,158,11,0.14)]"
                      : "border-amber-900/30"
                  }`}
                >
                  <div className="relative flex h-[26rem] items-center justify-center overflow-hidden bg-gradient-to-b from-red-950/50 via-stone-900 to-stone-950">
                    <span
                      className={`absolute left-2.5 top-2.5 z-10 rounded px-2 py-0.5 text-[11px] font-extrabold ${
                        member.rank === 0
                          ? "bg-amber-400 text-black"
                          : "border border-stone-700 bg-black/70 text-stone-300"
                      }`}
                    >
                      {member.rank === 0 ? "👑 LÍDER" : `#${position}`}
                    </span>
                    <span className="absolute right-2.5 top-2.5 z-10 flex h-7 w-7 items-center justify-center rounded-full border border-stone-700 bg-black/75 text-xs">
                      {info?.icon || "⚔️"}
                    </span>
                    {member.render ? (
                      <img
                        src={member.render}
                        alt={member.name}
                        className="h-full w-full object-cover object-top"
                        loading="lazy"
                      />
                    ) : (
                      <div className="px-3 text-center text-stone-600">
                        <span className="mb-1 block text-5xl opacity-40">
                          {info?.icon || "⚔️"}
                        </span>
                        <span className="text-[10px] uppercase tracking-wider">
                          {member.found ? "Clique para inspecionar" : "Perfil indisponível"}
                        </span>
                      </div>
                    )}
                    <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#120e0f] to-transparent" />
                    <div
                      className={`absolute bottom-2 left-3 z-10 flex h-11 w-11 flex-col items-center justify-center rounded-full border-2 bg-stone-950 shadow-lg ${
                        (member.level || 0) >= 60
                          ? "border-amber-400"
                          : "border-red-600"
                      }`}
                    >
                      <span className="text-sm font-black leading-none text-white">
                        {member.level ?? "—"}
                      </span>
                      <span className="text-[8px] uppercase tracking-tighter text-stone-400">
                        NÍVEL
                      </span>
                    </div>
                  </div>

                  <div className="flex min-h-[218px] flex-col justify-between p-3.5 pt-2">
                    <div>
                      <h3
                        className="truncate text-base font-bold tracking-wide"
                        style={{ color: info?.color || "#a8a29e" }}
                      >
                        {member.name.toLocaleUpperCase("pt-BR")}
                      </h3>
                      <p className="mt-0.5 text-[10px] font-semibold tracking-wider text-amber-400/80">
                        ⚔️ {GUILD_RANKS[member.rank] || `POSTO ${member.rank}`}
                      </p>
                      <p className="mt-1 text-xs text-stone-300">
                        <span style={{ color: info?.color || "#a8a29e" }}>
                          {member.className || info?.name || "Classe indisponível"}
                        </span>
                        {member.raceName ? ` · ${member.raceName}` : ""}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between border-b border-stone-800/80 pb-2.5 text-[11px] text-stone-400">
                        <span>{member.specName ? `✦ ${member.specName}` : "✦ —"}</span>
                        <span className="font-mono text-stone-500">
                          {member.talentSplit || ""}
                        </span>
                      </div>
                    </div>

                    <div className="my-2.5 grid grid-cols-2 gap-2 text-center">
                      {[0, 1].map((slot) => {
                        const profession = member.professions?.[slot];
                        return (
                          <div
                            key={slot}
                            className="rounded-lg border border-stone-800/80 bg-black/40 px-1 py-1.5"
                          >
                            <p className="text-lg leading-none">
                              {profession ? professionIcon(profession.name) : "➖"}
                            </p>
                            <p className="mt-1 truncate text-[10px] font-semibold text-stone-300">
                              {profession ? profession.name : "—"}
                            </p>
                            <p className="text-sm font-extrabold text-amber-400">
                              {profession?.skill ?? "—"}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between pt-1 text-[10px] text-stone-500">
                      <span className="text-emerald-400/80">
                        {member.found
                          ? (member.level || 0) >= 60
                            ? "pronto p/ raid"
                            : "clique p/ inspecionar"
                          : "perfil indisponível na API"}
                      </span>
                      <span>{timeAgo(member.lastLogin)}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </main>

      <footer className="border-t border-red-950/50 py-6 text-center text-xs text-stone-500">
        {roster?.guild} · Dados sincronizados via API Oficial da Blizzard
      </footer>

      {selectedMember && (
        <CharacterModal
          member={selectedMember}
          region={roster?.region || "us"}
          detail={detail}
          loading={detailLoading}
          error={detailError}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onRetry={() => setDetailRetry((retry) => retry + 1)}
          onClose={() => setSelectedName(null)}
        />
      )}
    </div>
  );
}

function SummaryPanel({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-red-900/30 bg-[#140f10]/90 p-5 shadow-[0_10px_30px_rgba(0,0,0,0.55)]">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
        {title}
      </p>
      {children}
    </div>
  );
}

function professionIcon(name: string) {
  const key = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const icons: [string, string][] = [
    ["alchem", "⚗️"],
    ["alquim", "⚗️"],
    ["blacksmith", "⚒️"],
    ["ferrar", "⚒️"],
    ["enchant", "✨"],
    ["encant", "✨"],
    ["engineer", "⚙️"],
    ["engenh", "⚙️"],
    ["herb", "🌿"],
    ["fitoter", "🌿"],
    ["leatherwork", "🧵"],
    ["curtum", "🧵"],
    ["mining", "⛏️"],
    ["minera", "⛏️"],
    ["skinning", "🔪"],
    ["esfola", "🔪"],
    ["tailor", "🪡"],
    ["alfaiat", "🪡"],
    ["jewel", "💎"],
    ["joalh", "💎"],
  ];
  return icons.find(([term]) => key.includes(term))?.[1] ?? "🛠";
}

function WowTooltip({
  open,
  onOpen,
  onClose,
  content,
  children,
}: {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  content: React.ReactNode;
  children: (props: React.ButtonHTMLAttributes<HTMLButtonElement> & {
    ref: React.RefObject<HTMLButtonElement | null>;
  }) => React.ReactNode;
}) {
  const [position, setPosition] = useState({ left: 8, top: 8 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tooltipId = useId();
  const cancelClose = () => {
    if (closeTimer.current !== null) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  };
  const scheduleClose = () => {
    cancelClose();
    closeTimer.current = setTimeout(onClose, 200);
  };
  useEffect(() => () => {
    if (closeTimer.current !== null) clearTimeout(closeTimer.current);
  }, []);

  useLayoutEffect(() => {
    if (!open) return;

    const positionTooltip = () => {
      const trigger = triggerRef.current;
      const tooltip = tooltipRef.current;
      if (!trigger || !tooltip) return;

      const bounds = trigger.getBoundingClientRect();
      const width = tooltip.offsetWidth;
      const height = tooltip.offsetHeight;
      const right = bounds.right + 8;
      const left = bounds.left - width - 8;
      setPosition({
        left: right + width <= window.innerWidth - 8
          ? right
          : left >= 8
            ? left
            : Math.max(8, Math.min(bounds.left, window.innerWidth - width - 8)),
        top: Math.max(8, Math.min(bounds.top, window.innerHeight - height - 8)),
      });
    };

    positionTooltip();
    window.addEventListener("resize", positionTooltip);
    const closeOnScroll = (event: Event) => {
      if (event.target instanceof Node && tooltipRef.current?.contains(event.target)) return;
      onClose();
    };
    window.addEventListener("scroll", closeOnScroll, true);
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !triggerRef.current?.contains(event.target) &&
        !tooltipRef.current?.contains(event.target)
      ) onClose();
    };
    window.addEventListener("keydown", closeOnEscape, true);
    window.addEventListener("pointerdown", closeOnOutsidePress, true);
    return () => {
      window.removeEventListener("resize", positionTooltip);
      window.removeEventListener("scroll", closeOnScroll, true);
      window.removeEventListener("keydown", closeOnEscape, true);
      window.removeEventListener("pointerdown", closeOnOutsidePress, true);
    };
  }, [open, onClose]);

  return (
    <>
      {children({
        ref: triggerRef,
        "aria-describedby": open ? tooltipId : undefined,
        onMouseEnter: () => {
          cancelClose();
          onOpen();
        },
        onMouseLeave: (event) => {
          if (
            document.activeElement !== event.currentTarget &&
            !(event.relatedTarget instanceof Node && tooltipRef.current?.contains(event.relatedTarget))
          ) scheduleClose();
        },
        onFocus: () => {
          cancelClose();
          onOpen();
        },
        onBlur: onClose,
        onClick: () => {
          cancelClose();
          onOpen();
        },
      })}
      {open && createPortal(
        <div
          ref={tooltipRef}
          id={tooltipId}
          role="tooltip"
          style={{ left: position.left, top: position.top }}
          onMouseEnter={cancelClose}
          onMouseLeave={(event) => {
            if (
              document.activeElement !== triggerRef.current &&
              !(event.relatedTarget instanceof Node && triggerRef.current?.contains(event.relatedTarget))
            ) scheduleClose();
          }}
          className="fixed z-[60] max-h-[calc(100vh-1rem)] w-72 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-md border border-[#777] bg-[#0b0b13]/95 p-3 font-[Arial,sans-serif] text-[13px] leading-[1.45] text-white shadow-[0_0_0_1px_#000,0_4px_18px_#000]"
        >
          {content}
        </div>,
        document.body
      )}
    </>
  );
}

function EquipmentItem({
  item,
  label,
  open,
  onOpen,
  onClose,
}: {
  item: CharacterEquipment;
  label: string;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  const qualityStyle = QUALITY_STYLES[item.quality] || QUALITY_STYLES.COMMON;
  const details = item.tooltipDetails;

  return (
    <div className="flex items-center rounded-lg border border-stone-800 bg-stone-900/90 transition hover:border-amber-500/60">
      <WowTooltip
        open={open}
        onOpen={onOpen}
        onClose={onClose}
        content={
          <>
            <p className={qualityStyle.split(" ").pop()}>{item.name}</p>
            {details?.appearance && (
              <div className="whitespace-pre-line text-[#c77dff]">
                <p>{details.appearance.label}</p>
                {details.appearance.names.map((name, index) => <p key={`${name}-${index}`}>{name}</p>)}
              </div>
            )}
            {details?.binding && <p>{details.binding}</p>}
            {details?.uniqueEquipped && <p>{details.uniqueEquipped}</p>}
            {details?.limitCategory && details.limitCategory !== details.uniqueEquipped && <p>{details.limitCategory}</p>}
            <div className="flex justify-between gap-4">
              <span>{details?.inventoryType || item.slotName || label}</span>
              {details?.subclass && <span className="text-right">{details.subclass}</span>}
            </div>
            {item.attributes?.length ? (
              <ul className="whitespace-pre-line">
                {item.attributes.map((attribute, index) => (
                  <li key={`${index}-${attribute}`} style={{ color: item.attributeColors?.[index] ?? undefined }}>
                    {attribute}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-stone-400">Atributos não informados pela Blizzard.</p>
            )}
            {details?.description && <p className="mt-2 whitespace-pre-line text-[#ffd100]">{details.description}</p>}
            {details?.set && (
              <div className="mt-3 whitespace-pre-line">
                {details.set.name && <p className="text-[#ffd100]">{details.set.name}</p>}
                {details.set.items.length > 0 && (
                  <ul className="pl-2">
                    {details.set.items.map((setItem, index) => (
                      <li
                        key={`${setItem.name}-${index}`}
                        className={setItem.equipped === true ? "text-[#ffd100]" : setItem.equipped === false ? "text-[#777]" : "text-stone-200"}
                      >
                        {setItem.name}
                      </li>
                    ))}
                  </ul>
                )}
                {details.set.effects.length > 0 && (
                  <ul className="mt-2">
                    {details.set.effects.map((effect, index) => (
                      <li
                        key={`${effect.text}-${index}`}
                        className={effect.active === true ? "text-[#1eff00]" : effect.active === false ? "text-[#777]" : "text-stone-200"}
                      >
                        {effect.text}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {(details?.durability || details?.requirements.length || details?.sellPrice) && (
              <div className="mt-3 whitespace-pre-line">
                {details.durability && <p>{details.durability}</p>}
                {details.requirements.map((requirement, index) => <p key={`${requirement}-${index}`}>{requirement}</p>)}
                {details.sellPrice && (
                  <p>
                    {details.sellPrice.header}{" "}
                    {([
                      ["gold", "ouro", "#ffd700"],
                      ["silver", "prata", "#c7c7cf"],
                      ["copper", "cobre", "#c87533"],
                    ] as const).map(([field, label, color]) => details.sellPrice?.[field] ? (
                      <span key={field} className="mr-1 whitespace-nowrap">
                        {details.sellPrice[field]} <span aria-label={label} style={{ color }}>●</span>
                      </span>
                    ) : null)}
                  </p>
                )}
              </div>
            )}
          </>
        }
      >
        {(triggerProps) => (
          <button
            {...triggerProps}
            type="button"
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded border bg-black ${qualityStyle}`}>
              {item.icon ? (
                <img src={item.icon} alt="" className="h-full w-full object-cover" />
              ) : (
                "⚔"
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className={`block truncate text-[11px] font-semibold ${qualityStyle.split(" ").pop()}`}>
                {item.name}
              </span>
              <span className="block truncate text-[10px] text-stone-400">
                {item.slotName || label}
                {item.level ? ` · iLvl ${item.level}` : ""}
              </span>
            </span>
          </button>
        )}
      </WowTooltip>
      {item.itemId && (
        <a
          href={`https://www.wowhead.com/forever/pt/item=${item.itemId}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Ver ${item.name} no Wowhead`}
          className="px-2 py-2 text-xs text-stone-400 hover:text-amber-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          ↗
        </a>
      )}
    </div>
  );
}


function TalentTree({
  tree,
  treeIndex,
  activeTalent,
  setActiveTalent,
}: {
  tree: CharacterTalentTree;
  treeIndex: number;
  activeTalent: string | null;
  setActiveTalent: React.Dispatch<React.SetStateAction<string | null>>;
}) {
  const columns = Math.max(4, ...tree.nodes.map((node) => node.column + 1));
  const rows = Math.max(1, ...tree.nodes.map((node) => node.row + 1));
  const nodeById = new Map(tree.nodes.map((node) => [node.id, node]));

  return (
    <section className="min-w-[170px] flex-1 rounded-xl border border-stone-800 bg-black/50 p-2.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h4 className="text-xs font-bold uppercase text-amber-400">{tree.name}</h4>
        <span className="shrink-0 rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-bold text-amber-300">
          {tree.spentPoints} pts
        </span>
      </div>
      <div
        className="relative grid"
        style={{
          gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
          aspectRatio: `${columns} / ${rows}`,
        }}
      >
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full text-stone-600"
          viewBox={`0 0 ${columns * 100} ${rows * 100}`}
          preserveAspectRatio="none"
        >
          {tree.nodes.flatMap((node) => node.lockedBy.map((id) => {
            const parent = nodeById.get(id);
            return parent ? (
              <line
                key={`${id}-${node.id}`}
                x1={parent.column * 100 + 50}
                y1={parent.row * 100 + 50}
                x2={node.column * 100 + 50}
                y2={node.row * 100 + 50}
                stroke="currentColor"
                strokeWidth="4"
              />
            ) : null;
          }))}
        </svg>
        {tree.nodes.map((node) => {
          const key = `${treeIndex}-${node.id}`;
          return (
            <WowTooltip
              key={node.id}
              open={activeTalent === key}
              onOpen={() => setActiveTalent(key)}
              onClose={() => setActiveTalent((active) => active === key ? null : active)}
              content={
                <>
                  <p className="font-bold text-[#ffd100]">{node.name}</p>
                  <p className="text-stone-300">Pontos: {node.rank}/{node.maxRank}</p>
                  <p className="mt-2 whitespace-pre-line">{node.description || "Descrição indisponível."}</p>
                </>
              }
            >
              {(triggerProps) => (
                <button
                  {...triggerProps}
                  type="button"
                  style={{ gridColumn: node.column + 1, gridRow: node.row + 1 }}
                  aria-label={`${node.name}: ${node.rank} de ${node.maxRank} pontos`}
                  className={`relative z-10 m-[8%] min-h-0 min-w-0 rounded border bg-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400 ${node.rank ? "border-amber-400 text-amber-300" : "border-stone-600 text-stone-400"}`}
                >
                  {node.icon ? (
                    <img
                      src={node.icon}
                      alt=""
                      className={`h-full w-full rounded object-cover ${node.rank ? "" : "grayscale opacity-50"}`}
                    />
                  ) : (
                    <span className="text-sm font-bold">{node.name.charAt(0)}</span>
                  )}
                  <span className={`absolute -bottom-1 -right-1 rounded border bg-black px-0.5 text-[9px] font-bold ${node.rank ? "border-amber-500 text-amber-300" : "border-stone-700 text-stone-400"}`}>
                    {node.rank}/{node.maxRank}
                  </span>
                </button>
              )}
            </WowTooltip>
          );
        })}
      </div>
    </section>
  );
}

function TalentTrees({ trees }: { trees: CharacterTalentTree[] }) {
  const [activeTalent, setActiveTalent] = useState<string | null>(null);
  return (
    <div className="flex items-start gap-2 overflow-x-auto pb-2">
      {trees.map((tree, index) => (
        <TalentTree
          key={`${tree.name}-${index}`}
          tree={tree}
          treeIndex={index}
          activeTalent={activeTalent}
          setActiveTalent={setActiveTalent}
        />
      ))}
    </div>
  );
}

function CharacterModal({
  member,
  region,
  detail,
  loading,
  error,
  activeTab,
  onTabChange,
  onRetry,
  onClose,
}: {
  member: GuildMember;
  region: string;
  detail: CharacterProfile | null;
  loading: boolean;
  error: string | null;
  activeTab: ModalTab;
  onTabChange: (tab: ModalTab) => void;
  onRetry: () => void;
  onClose: () => void;
}) {
  const [activeEquipmentSlot, setActiveEquipmentSlot] = useState<string | null>(null);
  const classInfo = CLASS_INFO[member.classId || 0];
  const armorySlug = member.name
    .normalize("NFC")
    .trim()
    .toLocaleLowerCase("pt-BR")
    .replace(/\s+/g, "-");
  const armoryUrl = `https://worldofwarcraft.blizzard.com/pt-br/forever/${region}/armory/character/${encodeURIComponent(armorySlug)}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-3 backdrop-blur-sm md:p-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="character-modal-title"
        className="my-auto w-full max-w-6xl overflow-hidden rounded-2xl border border-amber-500/35 bg-[#110e10] shadow-2xl"
      >
        <header className="flex items-center justify-between gap-4 border-b border-stone-800 bg-gradient-to-r from-red-950/70 via-[#181214] to-[#141113] px-5 py-4">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-full border-2 border-amber-400 bg-stone-950">
              <span className="text-base font-black leading-none text-white">
                {member.level ?? "—"}
              </span>
              <span className="text-[8px] uppercase text-stone-400">NÍVEL</span>
            </div>
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-xs text-stone-300">
                <span style={{ color: classInfo?.color || "#fff" }}>
                  {classInfo?.icon || "⚔️"}{" "}
                  {member.className || classInfo?.name || "Classe indisponível"}
                </span>
                {member.raceName && <span>· {member.raceName}</span>}
                <span>· {GUILD_RANKS[member.rank] || `Posto ${member.rank}`}</span>
              </p>
              <h2
                id="character-modal-title"
                className="truncate text-xl font-black tracking-wide text-white md:text-3xl"
              >
                {member.name.toLocaleUpperCase("pt-BR")}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-stone-400">
                <span className="rounded border border-stone-800 bg-black/50 px-2 py-0.5">
                  ILVL <b className="text-stone-200">{detail?.avgIlvl ?? "—"}</b>
                </span>
                <span className="rounded border border-stone-800 bg-black/50 px-2 py-0.5">
                  {timeAgo(detail?.lastLogin ?? member.lastLogin)}
                </span>
                <a
                  href={armoryUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded border border-red-800/60 bg-red-950/70 px-2 py-0.5 text-amber-300 transition hover:bg-red-900/70"
                >
                  Ver no Armory Oficial ↗
                </a>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar detalhes do personagem"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-stone-700 bg-stone-900 text-stone-300 hover:border-amber-400 hover:text-white"
          >
            ✕
          </button>
        </header>

        {loading ? (
          <div className="py-16 text-center text-sm text-stone-400">
            Carregando equipamentos, talentos e atributos do personagem...
          </div>
        ) : error ? (
          <div className="p-8 text-center">
            <p className="text-sm text-red-400">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-4 rounded-lg bg-red-800 px-4 py-2 text-sm text-white hover:bg-red-700"
            >
              Tentar novamente
            </button>
          </div>
        ) : detail ? (
          <div className="grid max-h-[78vh] grid-cols-1 gap-5 overflow-y-auto p-5 lg:grid-cols-12">
            <section className="lg:col-span-5">
              <div className="mb-4 flex h-72 items-center justify-center overflow-hidden rounded-xl border border-stone-800 bg-gradient-to-b from-red-950/30 via-stone-950 to-stone-900 p-2">
                {detail.render ? (
                  <img
                    src={detail.render}
                    alt={`Visualização de ${member.name}`}
                    className="h-full max-w-full object-contain"
                  />
                ) : (
                  <p className="px-4 text-center text-xs text-stone-500">
                    Render 3D indisponível na API para este personagem
                  </p>
                )}
              </div>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-amber-400">
                Equipamentos
              </h3>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {EQUIPMENT_SLOTS.map(([slot, label]) => {
                  const item = detail.equipment.find(
                    (equipment) => equipment.slot === slot
                  );
                  if (!item) {
                    return (
                      <div
                        key={slot}
                        className="flex items-center gap-2 rounded-lg border border-stone-800/70 bg-black/40 p-1.5 opacity-60"
                      >
                        <div className="h-9 w-9 shrink-0 rounded border border-stone-800 bg-stone-900" />
                        <div className="min-w-0">
                          <p className="truncate text-[11px] text-stone-500">{label}</p>
                          <p className="text-[10px] text-stone-600">vazio</p>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <EquipmentItem
                      key={slot}
                      item={item}
                      label={label}
                      open={activeEquipmentSlot === slot}
                      onOpen={() => setActiveEquipmentSlot(slot)}
                      onClose={() => setActiveEquipmentSlot((active) => active === slot ? null : active)}
                    />
                  );
                })}
              </div>
            </section>

            <section className="flex flex-col rounded-xl border border-stone-800/90 bg-stone-950/80 p-4 lg:col-span-7">
              <div className="mb-4 grid grid-cols-3 gap-1 rounded-lg border border-stone-800 bg-black/60 p-1">
                <ModalTabButton
                  active={activeTab === "equipment"}
                  onClick={() => onTabChange("equipment")}
                >
                  Resumo
                </ModalTabButton>
                <ModalTabButton
                  active={activeTab === "talents"}
                  onClick={() => onTabChange("talents")}
                >
                  Talentos {detail.talentSplit ? `· ${detail.talentSplit}` : ""}
                </ModalTabButton>
                <ModalTabButton
                  active={activeTab === "stats"}
                  onClick={() => onTabChange("stats")}
                >
                  Atributos
                </ModalTabButton>
              </div>

              {detail.warnings.length > 0 && (
                <p className="mb-3 rounded-lg border border-amber-900/60 bg-amber-950/30 p-2 text-xs text-amber-200">
                  Alguns dados não estão disponíveis: {detail.warnings.join(" ")}
                </p>
              )}

              {activeTab === "equipment" && (
                <div className="space-y-3 text-xs">
                  <div className="rounded-xl border border-stone-800 bg-black/50 p-3">
                    <p className="text-sm font-bold text-amber-400">
                      {detail.specName || member.className || "Resumo do personagem"}
                    </p>
                    <p className="mt-1 text-stone-400">
                      {detail.role ? `Função principal: ${detail.role}` : "Especialização indisponível"}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <SummaryValue label="NÍVEL" value={detail.level ?? "—"} />
                    <SummaryValue label="NÍVEL DE ITEM" value={detail.avgIlvl ?? "—"} />
                    <SummaryValue label="FACÇÃO" value={member.faction || "—"} />
                    <SummaryValue label="REGRAS" value={detail.ruleset || "WoW Forever"} />
                  </div>
                  <p className="pt-2 text-center text-stone-500">
                    Os itens equipados aparecem ao lado. Selecione as abas para conferir talentos e atributos.
                  </p>
                </div>
              )}

              {activeTab === "talents" && (
                <div className="max-h-[56vh] overflow-y-auto pr-1 font-[Arial,sans-serif] text-xs">
                  {detail.talentTrees?.length ? (
                    <>
                      <p className="mb-3 text-stone-400">
                        Talentos destacados são os pontos investidos. Passe o mouse ou selecione um talento para ver os detalhes.
                      </p>
                      <TalentTrees trees={detail.talentTrees} />
                      {detail.talentTrees.some((tree) => tree.nodes.some((node) => !node.icon)) && (
                        <p className="mt-2 text-stone-500">Alguns ícones não estão disponíveis na Blizzard.</p>
                      )}
                    </>
                  ) : detail.specializations.length === 0 ? (
                    <p className="py-8 text-center text-stone-500">
                      Talentos indisponíveis na API para este personagem.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      <p className="text-amber-300">A árvore visual está indisponível. Veja os talentos informados pela Blizzard:</p>
                      {detail.specializations.map((tree) => (
                      <div
                        key={tree.name}
                        className="rounded-xl border border-stone-800 bg-black/50 p-3"
                      >
                        <div className="mb-2 flex items-center justify-between gap-3">
                          <span className="font-bold uppercase text-amber-400">
                            {tree.name}
                          </span>
                          <span className="shrink-0 rounded-full bg-amber-500/20 px-2 py-0.5 font-bold text-amber-300">
                            {tree.spentPoints} pts
                          </span>
                        </div>
                        {tree.talents.length === 0 ? (
                          <p className="text-[11px] text-stone-500">
                            Nenhum ponto investido.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {tree.talents.map((talent) => (
                              <a
                                key={`${talent.spellId}-${talent.name}`}
                                href={
                                  talent.spellId
                                    ? `https://www.wowhead.com/forever/pt/spell=${talent.spellId}`
                                    : undefined
                                }
                                target={talent.spellId ? "_blank" : undefined}
                                rel={talent.spellId ? "noopener noreferrer" : undefined}
                                title={talent.description}
                                className="rounded border border-stone-700 bg-stone-900 px-2 py-1 text-stone-200 hover:border-amber-400"
                              >
                                {talent.name}{" "}
                                <b className="text-amber-400">({talent.rank})</b>
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === "stats" && (
                <CharacterStatsPanel stats={detail.stats} />
              )}
            </section>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function ModalTabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-md px-2 py-1.5 text-xs font-semibold transition ${
        active
          ? "bg-stone-800 text-amber-300"
          : "text-stone-400 hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}

function SummaryValue({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-stone-800 bg-black/50 p-3">
      <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-amber-400">
        {label}
      </p>
      <p className="text-sm font-semibold text-stone-200">{value}</p>
    </div>
  );
}

function CharacterStatsPanel({ stats }: { stats: CharacterStats | null }) {
  if (!stats) {
    return (
      <p className="py-8 text-center text-xs text-stone-500">
        Atributos indisponíveis na API para este personagem.
      </p>
    );
  }

  const sections: Array<{
    title: string;
    values: Array<[string, number | null, string?]>;
  }> = [
    {
      title: "GERAL",
      values: [
        ["Vida", stats.health],
        [stats.powerType, stats.power],
        ["Força", stats.strength],
        ["Agilidade", stats.agility],
        ["Vigor", stats.stamina],
        ["Intelecto", stats.intellect],
        ["Espírito", stats.spirit],
      ],
    },
    {
      title: "ATAQUE & FEITIÇOS",
      values: [
        ["Poder de Ataque", stats.attackPower],
        ["Crítico Corpo a Corpo", stats.meleeCrit, "%"],
        ["Crítico à Distância", stats.rangedCrit, "%"],
        ["Poder Mágico", stats.spellPower],
        ["Crítico Mágico", stats.spellCrit, "%"],
        ["Regen. de Mana", stats.manaRegen],
      ],
    },
    {
      title: "DEFESA",
      values: [
        ["Armadura", stats.armor],
        ["Defesa", stats.defense],
        ["Esquiva", stats.dodge, "%"],
        ["Aparo", stats.parry, "%"],
        ["Bloqueio", stats.block, "%"],
      ],
    },
  ];

  return (
    <div className="max-h-[56vh] space-y-3 overflow-y-auto pr-1">
      {sections.map((section) => (
        <section
          key={section.title}
          className="space-y-1.5 rounded-xl border border-stone-800 bg-black/50 p-3"
        >
          <h3 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-amber-400">
            {section.title}
          </h3>
          {section.values.map(([label, value, suffix]) => (
            <div key={label} className="flex justify-between gap-4 text-xs">
              <span className="text-stone-400">{label}</span>
              <b className="text-stone-200">{formatStat(value, suffix)}</b>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
