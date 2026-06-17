import { MCPServer, text } from "mcp-use/server";
import { z } from "zod";

const cache = new Map<string, any>();

async function fetchJson(url: string) {
  if (cache.has(url)) return cache.get(url);
  const res = await fetch(url);
  if (!res.ok) {
    if (res.status === 404) throw new Error("NOT_FOUND");
    throw new Error(`HTTP ${res.status}`);
  }
  const data = await res.json();
  cache.set(url, data);
  return data;
}

const server = new MCPServer({
  name: "pokemon-mcp",
  version: "1.0.0",
  description: "Fetch Pokémon info from PokéAPI",
  baseUrl: process.env.MCP_URL || "http://localhost:3000",
});

server.tool(
  {
    name: "get_pokemon",
    description: "Get stats, types, and abilities for a Pokémon by name or ID",
    schema: z.object({
      name: z.string().describe("Pokémon name or Pokédex ID"),
    }),
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ name }) => {
    const url = `https://pokeapi.co/api/v2/pokemon/${name.toLowerCase()}`;

    let data: any;
    try {
      data = await fetchJson(url);
    } catch (err: any) {
      if (err.message === "NOT_FOUND")
        return text(`Couldn't find a Pokémon named "${name}". Check the spelling or try a Pokédex number.`);
      return text(`Failed to fetch Pokémon data: ${err.message}`);
    }

    const types = data.types.map((t: any) => t.type.name).join(", ");
    const abilities = data.abilities.map((a: any) => a.ability.name).join(", ");
    const stats = data.stats
      .map((s: any) => `${s.stat.name}: ${s.base_stat}`)
      .join(" | ");

    const summary = `#${data.id} ${data.name.toUpperCase()}
Height: ${data.height / 10} m  |  Weight: ${data.weight / 10} kg
Types: ${types}
Abilities: ${abilities}
Base stats — ${stats}`;

    return text(summary);
  }
);

// Recursively flattens the nested evolves_to tree into readable lines
function flattenChain(node: any, indent = 0): string[] {
  const prefix = indent === 0 ? "" : "  ".repeat(indent) + "→ ";
  const lines = [`${prefix}${node.species.name}`];
  for (const next of node.evolves_to) {
    lines.push(...flattenChain(next, indent + 1));
  }
  return lines;
}

server.tool(
  {
    name: "get_evolution_chain",
    description: "Get the full evolution chain for a Pokémon by name or ID",
    schema: z.object({
      name: z.string().describe("Pokémon name or Pokédex ID"),
    }),
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ name }) => {
    // Hop 1: species endpoint gives us the evolution_chain URL
    let species: any;
    try {
      species = await fetchJson(`https://pokeapi.co/api/v2/pokemon-species/${name.toLowerCase()}`);
    } catch (err: any) {
      if (err.message === "NOT_FOUND")
        return text(`Couldn't find a Pokémon named "${name}".`);
      return text(`Failed to fetch species data: ${err.message}`);
    }

    // Hop 2: fetch the actual chain
    let chainData: any;
    try {
      chainData = await fetchJson(species.evolution_chain.url);
    } catch (err: any) {
      return text(`Failed to fetch evolution chain: ${err.message}`);
    }

    const lines = flattenChain(chainData.chain);
    return text(`Evolution chain for ${name}:\n${lines.join("\n")}`);
  }
);

server.tool(
  {
    name: "get_ability",
    description: "Get the description and affected Pokémon for an ability by name",
    schema: z.object({
      name: z.string().describe("Ability name (e.g. overgrow, levitate)"),
    }),
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ name }) => {
    let data: any;
    try {
      data = await fetchJson(`https://pokeapi.co/api/v2/ability/${name.toLowerCase()}`);
    } catch (err: any) {
      if (err.message === "NOT_FOUND")
        return text(`Couldn't find an ability named "${name}".`);
      return text(`Failed to fetch ability data: ${err.message}`);
    }

    const effect = data.effect_entries.find((e: any) => e.language.name === "en");
    const shortEffect = data.flavor_text_entries.find((e: any) => e.language.name === "en");
    const pokemon = data.pokemon.map((p: any) => p.pokemon.name).join(", ");

    const summary = `${data.name.toUpperCase()}
Effect: ${effect?.effect ?? shortEffect?.flavor_text ?? "No description available."}
Pokémon with this ability: ${pokemon}`;

    return text(summary);
  }
);

server.tool(
  {
    name: "get_move",
    description: "Get power, accuracy, type, and effect for a move by name",
    schema: z.object({
      name: z.string().describe("Move name (e.g. flamethrower, thunderbolt)"),
    }),
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ name }) => {
    let data: any;
    try {
      data = await fetchJson(`https://pokeapi.co/api/v2/move/${name.toLowerCase()}`);
    } catch (err: any) {
      if (err.message === "NOT_FOUND")
        return text(`Couldn't find a move named "${name}".`);
      return text(`Failed to fetch move data: ${err.message}`);
    }

    const effect = data.effect_entries.find((e: any) => e.language.name === "en");
    const effectText = (effect?.short_effect ?? "No description available.").replace(
      "$effect_chance",
      data.effect_chance ?? "?"
    );

    const summary = `${data.name.toUpperCase()}
Type: ${data.type.name}  |  Category: ${data.damage_class.name}
Power: ${data.power ?? "—"}  |  Accuracy: ${data.accuracy ?? "—"}%  |  PP: ${data.pp}
Effect: ${effectText}`;

    return text(summary);
  }
);

const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3000;
console.log(`Server running on port ${PORT}`);
server.listen(PORT);
