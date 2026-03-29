/**
 * Pushes @color_primitives.brand hex values from tokens.json to Figma via Variables REST API.
 * Requires Enterprise + token scopes: file_variables:read, file_variables:write.
 *
 * Usage: node --env-file=../../.env pushBrandPrimitivesToFigma.mjs
 */
import fs from "fs";

const FILE_KEY = process.env.FIGMA_FILE_KEY;
const TOKEN = process.env.FIGMA_ACCESS_TOKEN;
const NAMESPACE = "com.figma.sds";

function hexToFigmaColor(hex) {
  const raw = hex.replace("#", "");
  const full = raw.length === 8 ? raw : raw.slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const a = raw.length === 8 ? parseInt(raw.slice(6, 8), 16) / 255 : 1;
  return { r, g, b, a };
}

async function main() {
  if (!FILE_KEY || !TOKEN) {
    console.error("Set FIGMA_FILE_KEY and FIGMA_ACCESS_TOKEN in .env");
    process.exit(1);
  }

  const tokens = JSON.parse(fs.readFileSync("./tokens.json", "utf8"));
  const primitives = tokens["@color_primitives"];
  if (!primitives?.brand) {
    console.error("No @color_primitives.brand in tokens.json");
    process.exit(1);
  }

  const getRes = await fetch(
    `https://api.figma.com/v1/files/${FILE_KEY}/variables/local`,
    { headers: { "X-Figma-Token": TOKEN } },
  );
  const getJson = await getRes.json();
  if (!getRes.ok || getJson.error) {
    console.error("GET variables failed:", getJson.message || getJson);
    process.exit(1);
  }

  const collections = Object.values(getJson.meta.variableCollections);
  const col = collections.find(
    (c) => c.name.trim().toLowerCase() === "color primitives",
  );
  if (!col) {
    console.error(
      'Could not find collection "color primitives". Found:',
      collections.map((c) => c.name),
    );
    process.exit(1);
  }

  const modeId = col.modes[0]?.modeId;
  if (!modeId) {
    console.error("No mode on color primitives collection");
    process.exit(1);
  }

  const variableModeValues = [];
  for (const [step, node] of Object.entries(primitives.brand)) {
    const ext = node.$extensions?.[NAMESPACE];
    if (!ext?.figmaId || !node.$value) continue;
    variableModeValues.push({
      variableId: ext.figmaId,
      modeId,
      value: hexToFigmaColor(node.$value),
    });
  }

  if (!variableModeValues.length) {
    console.error("No brand variables with figmaId to push");
    process.exit(1);
  }

  const postRes = await fetch(
    `https://api.figma.com/v1/files/${FILE_KEY}/variables`,
    {
      method: "POST",
      headers: {
        "X-Figma-Token": TOKEN,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ variableModeValues }),
    },
  );
  const postJson = await postRes.json();
  if (!postRes.ok || postJson.error) {
    console.error("POST variables failed:", postJson.message || postJson);
    process.exit(1);
  }

  console.log(`Updated ${variableModeValues.length} brand color variables in Figma.`);
}

main();
