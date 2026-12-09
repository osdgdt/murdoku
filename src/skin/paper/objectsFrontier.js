// Paper-cut artwork for the frontier and the ice age (viewBox 0 0 64 64, same recipe as objectsSea.js). All of them fill
// their cell: nobody can stand there.
import { SHADOW_FILTER_ID } from "./defs.js";

const L = (shape, fill, dy = 2) =>
  `<g><g transform="translate(0 ${dy})" fill="rgba(40,25,10,.3)" filter="url(#${SHADOW_FILTER_ID})">${shape}</g><g fill="${fill}">${shape}</g></g>`;

export const FRONTIER_OBJECT_ART = {
  sack:
    L(`<path d="M24 18C14 26 8 40 12 50C20 58 44 58 52 50C56 40 50 26 40 18Z"/>`, "#cfae74") +
    L(`<path d="M22 10L32 16 42 10 40 20 24 20Z"/>`, "#b8955c", 1) +
    `<path d="M23 19H41" stroke="#7a5230" stroke-width="3" stroke-linecap="round"/>` +
    `<path d="M22 34C28 38 36 38 42 34" stroke="rgba(122,82,48,.5)" stroke-width="2" stroke-linecap="round" fill="none"/>`,
  dynamite:
    L(`<rect x="12" y="22" width="12" height="34" rx="3"/><rect x="40" y="22" width="12" height="34" rx="3"/>`, "#b8382c") +
    L(`<rect x="26" y="18" width="12" height="38" rx="3"/>`, "#d24a3a", 1.4) +
    `<rect x="9" y="34" width="46" height="7" rx="2" fill="#3a2a22"/>` +
    `<path d="M32 18C32 10 40 12 44 7" stroke="#6b4a2f" stroke-width="2.4" stroke-linecap="round" fill="none"/>` +
    `<circle cx="45" cy="6" r="4" fill="#f4b22c"/>`,
  cactus:
    L(`<rect x="26" y="8" width="13" height="48" rx="6.5"/>`, "#4f8f4a") +
    L(`<path d="M26 38H18C13 38 10 35 10 30V22C10 18 18 18 18 22V30H26Z"/>`, "#5da257", 1.4) +
    L(`<path d="M39 32H46V18C46 14 54 14 54 18V32C54 37 51 40 46 40H39Z"/>`, "#5da257", 1.4) +
    `<path d="M32.5 14V50" stroke="rgba(255,255,255,.35)" stroke-width="2" stroke-linecap="round" stroke-dasharray="2 6"/>`,
  bush:
    L(
      `<circle cx="20" cy="38" r="14"/><circle cx="44" cy="38" r="14"/><circle cx="32" cy="26" r="15"/><circle cx="32" cy="42" r="14"/>`,
      "#3f7a45"
    ) +
    L(`<circle cx="23" cy="31" r="8"/><circle cx="40" cy="28" r="7"/><circle cx="36" cy="43" r="8"/>`, "#58975a", 1) +
    `<circle cx="20" cy="42" r="2.2" fill="#a8d08a"/><circle cx="34" cy="22" r="2.2" fill="#a8d08a"/><circle cx="47" cy="40" r="2.2" fill="#a8d08a"/>`,
  loom:
    L(`<rect x="8" y="10" width="7" height="46" rx="2"/><rect x="49" y="10" width="7" height="46" rx="2"/>`, "#7a5230", 1) +
    L(`<rect x="6" y="10" width="52" height="8" rx="3"/><rect x="6" y="44" width="52" height="8" rx="3"/>`, "#a06a3a", 1.4) +
    `<path d="M20 18V44M26 18V44M32 18V44M38 18V44M44 18V44" stroke="#e6d3a0" stroke-width="2"/>` +
    `<rect x="15" y="30" width="34" height="14" fill="#b8382c"/><path d="M15 36H49" stroke="#e6d3a0" stroke-width="2"/>`,
  water_wheel:
    L(`<circle cx="32" cy="32" r="24"/>`, "#8a5a32") +
    `<circle cx="32" cy="32" r="17" fill="#c9b184"/>` +
    `<path d="M32 6V58M6 32H58M14 14L50 50M50 14L14 50" stroke="#6b4a2f" stroke-width="4" stroke-linecap="round"/>` +
    `<circle cx="32" cy="32" r="6" fill="#3a2a22"/>` +
    `<path d="M8 54C16 48 24 60 32 54C40 48 48 60 56 54" stroke="#4d93c2" stroke-width="3.5" stroke-linecap="round" fill="none"/>`,
  hay_bale:
    L(`<rect x="6" y="18" width="52" height="36" rx="8"/>`, "#dcb443") +
    `<path d="M10 26H54M9 36H55M10 46H54" stroke="#b8902c" stroke-width="2" stroke-dasharray="9 4"/>` +
    `<path d="M20 18V54M44 18V54" stroke="#8a5a32" stroke-width="3.5"/>`,
  piano:
    L(`<rect x="6" y="14" width="52" height="40" rx="4"/>`, "#3a2a22") +
    `<rect x="10" y="38" width="44" height="12" fill="#f3ead6"/>` +
    `<path d="M16 38V50M22 38V50M28 38V50M34 38V50M40 38V50M46 38V50" stroke="#3a2a22" stroke-width="1.4"/>` +
    `<path d="M18 38V45M24 38V45M36 38V45M42 38V45" stroke="#14100c" stroke-width="3.6"/>`,
  counter:
    L(`<rect x="4" y="22" width="56" height="32" rx="3"/>`, "#8a5a32") +
    L(`<rect x="2" y="16" width="60" height="9" rx="3"/>`, "#c08a50", 1) +
    `<path d="M20 30V50M32 30V50M44 30V50" stroke="#6b4a2f" stroke-width="2.5"/>`,
  safe:
    L(`<rect x="10" y="10" width="44" height="46" rx="5"/>`, "#59656f") +
    `<rect x="16" y="16" width="32" height="34" rx="3" fill="#7d8a94"/>` +
    `<circle cx="30" cy="32" r="8" fill="#d8dde1"/><circle cx="30" cy="32" r="2.4" fill="#2b3036"/>` +
    `<path d="M43 26V40" stroke="#d8dde1" stroke-width="3.5" stroke-linecap="round"/>`,
  cash_register:
    L(`<path d="M10 38H54L58 54H6Z"/>`, "#7a5230") +
    L(`<rect x="14" y="20" width="36" height="20" rx="4"/>`, "#b8955c", 1.2) +
    `<rect x="20" y="9" width="24" height="12" rx="2" fill="#f3ead6" stroke="#6b4a2f" stroke-width="2"/>` +
    `<path d="M20 28H22M28 28H30M36 28H38M44 28H46M20 34H22M28 34H30M36 34H38M44 34H46" stroke="#3a2a22" stroke-width="3" stroke-linecap="round"/>`,
  coal:
    L(`<path d="M6 50L14 36 24 40 30 26 40 34 46 28 58 50Z"/>`, "#2f3136") +
    L(`<path d="M16 48L22 40 28 48ZM32 46L38 36 46 46Z"/>`, "#4a4e55", 1) +
    `<path d="M30 28L34 34M46 30L49 36" stroke="rgba(255,255,255,.35)" stroke-width="2" stroke-linecap="round"/>`,
  time_machine:
    L(`<circle cx="32" cy="30" r="22"/>`, "#b8955c") +
    `<circle cx="32" cy="30" r="16" fill="#5b46a8"/>` +
    `<path d="M32 20V30L40 34" stroke="#f4e9c8" stroke-width="3" stroke-linecap="round" fill="none"/>` +
    `<path d="M22 22C28 14 40 14 44 24" stroke="#a9e0ee" stroke-width="2" fill="none" stroke-dasharray="4 4"/>` +
    L(`<rect x="12" y="50" width="40" height="7" rx="2"/>`, "#6b4a2f", 1),
  blood_pool:
    // low and flat: a person can stand in it
    L(`<path d="M12 34C6 24 18 16 28 20C36 8 54 16 50 28C62 34 56 48 44 46C40 58 20 56 20 46C10 48 6 40 12 34Z"/>`, "#a8251d", 1) +
    `<circle cx="54" cy="50" r="4" fill="#a8251d"/><circle cx="10" cy="14" r="3" fill="#a8251d"/>` +
    `<path d="M22 30C26 24 34 24 36 26" stroke="rgba(255,255,255,.45)" stroke-width="2.4" stroke-linecap="round" fill="none"/>`,
  barrier:
    L(`<rect x="4" y="24" width="56" height="9" rx="3"/><rect x="4" y="40" width="56" height="9" rx="3"/>`, "#c08a50", 1.2) +
    L(`<rect x="10" y="16" width="8" height="40" rx="2"/><rect x="46" y="16" width="8" height="40" rx="2"/>`, "#8a5a32", 1.4) +
    `<path d="M22 26L28 31M34 26L40 31M22 42L28 47M34 42L40 47" stroke="#b8382c" stroke-width="3"/>`,
  house:
    // a house seen from the front, with room to be inside it
    L(`<rect x="12" y="30" width="40" height="26" rx="2"/>`, "#d7a768") +
    L(`<path d="M6 32L32 8 58 32Z"/>`, "#a8452f", 1.4) +
    `<rect x="27" y="40" width="11" height="16" fill="#6b4a2f"/><rect x="16" y="37" width="8" height="8" fill="#a9e0ee"/><rect x="41" y="37" width="8" height="8" fill="#a9e0ee"/>`,
  catapult:
    L(`<rect x="8" y="40" width="48" height="9" rx="3"/>`, "#8a5a32") +
    L(`<circle cx="16" cy="50" r="8"/><circle cx="48" cy="50" r="8"/>`, "#6b4a2f", 1) +
    L(`<path d="M20 42L46 12 51 16 27 44Z"/>`, "#c08a50", 1.4) +
    L(`<circle cx="49" cy="11" r="8"/>`, "#8f979c", 1) +
    `<path d="M32 40L36 26L40 40" stroke="#6b4a2f" stroke-width="4" fill="none"/>`,
  debris:
    L(`<path d="M6 52L14 38 24 44 20 54ZM24 52L32 30 44 40 40 54ZM42 52L50 40 58 52Z"/>`, "#8f979c") +
    L(`<rect x="12" y="26" width="28" height="6" rx="2" transform="rotate(24 26 29)"/>`, "#8a5a32", 1) +
    `<circle cx="50" cy="28" r="3.5" fill="#aab2b6"/><circle cx="12" cy="20" r="2.5" fill="#aab2b6"/>`,
  monkey:
    // sitting, low enough to share the cell with a person
    L(`<ellipse cx="30" cy="42" rx="14" ry="13"/>`, "#8a5a32") +
    L(`<circle cx="30" cy="22" r="12"/><circle cx="17" cy="21" r="5"/><circle cx="43" cy="21" r="5"/>`, "#8a5a32", 1.4) +
    `<ellipse cx="30" cy="26" rx="8" ry="7" fill="#e6c9a0"/><circle cx="26" cy="21" r="1.8" fill="#231610"/><circle cx="34" cy="21" r="1.8" fill="#231610"/>` +
    `<path d="M44 46C58 48 58 30 49 33" stroke="#8a5a32" stroke-width="4" stroke-linecap="round" fill="none"/>`,
  shell:
    L(`<path d="M32 52C12 50 6 34 10 24C18 10 46 10 54 24C58 34 52 50 32 52Z"/>`, "#f0b9a0") +
    `<path d="M32 50L14 24M32 50L23 15M32 50V13M32 50L41 15M32 50L50 24" stroke="#b87560" stroke-width="2.4" stroke-linecap="round"/>`,
  cat:
    L(`<path d="M20 54C16 40 20 30 30 28L34 28C46 32 46 46 42 54Z"/>`, "#d98b3a") +
    L(`<path d="M20 22L21 7 29 13 35 13 43 7 44 22C42 32 22 32 20 22Z"/>`, "#d98b3a", 1.4) +
    `<circle cx="27" cy="20" r="1.8" fill="#231610"/><circle cx="37" cy="20" r="1.8" fill="#231610"/>` +
    `<path d="M42 52C54 52 56 40 50 34" stroke="#d98b3a" stroke-width="4.5" stroke-linecap="round" fill="none"/>`,
  crocodile:
    L(`<path d="M4 38C14 26 34 24 46 32L60 30V38L46 42C34 50 16 48 4 38Z"/>`, "#4f8f4a") +
    L(`<rect x="16" y="44" width="6" height="9" rx="2"/><rect x="34" y="44" width="6" height="9" rx="2"/>`, "#3f7a45", 1) +
    `<path d="M16 30L20 24 24 29 28 23 32 29" stroke="#3f7a45" stroke-width="3" fill="none"/>` +
    `<circle cx="47" cy="31" r="2.2" fill="#231610"/><path d="M48 38H60" stroke="#f3ead6" stroke-width="2" stroke-dasharray="2 2"/>`,
  basket:
    L(`<path d="M10 28H54L46 54H18Z"/>`, "#c08a50") +
    L(`<ellipse cx="32" cy="28" rx="23" ry="7"/>`, "#e6c27a", 1) +
    `<path d="M16 36H48M19 45H45M24 30L28 52M40 30L36 52" stroke="#8a5a32" stroke-width="2.4"/>`,
  papyrus:
    L(
      `<rect x="8" y="16" width="48" height="12" rx="6"/><rect x="12" y="30" width="44" height="12" rx="6"/><rect x="8" y="44" width="46" height="12" rx="6"/>`,
      "#eeda9c"
    ) +
    `<circle cx="14" cy="22" r="3.4" fill="#b8955c"/><circle cx="50" cy="36" r="3.4" fill="#b8955c"/><circle cx="14" cy="50" r="3.4" fill="#b8955c"/>`,
  lava:
    L(`<path d="M6 44C8 30 18 34 22 24C28 14 42 16 44 28C56 28 62 40 56 50C40 60 14 56 6 44Z"/>`, "#d9481c", 1) +
    `<path d="M18 42C24 36 30 46 36 38C42 32 48 42 52 40" stroke="#ffc23d" stroke-width="4" stroke-linecap="round" fill="none"/>` +
    `<circle cx="30" cy="26" r="3" fill="#ffc23d"/><circle cx="14" cy="14" r="3" fill="#d9481c"/>`,
  bear:
    L(`<ellipse cx="32" cy="42" rx="19" ry="15"/>`, "#6e4a2e") +
    L(`<circle cx="32" cy="23" r="13"/><circle cx="21" cy="13" r="6"/><circle cx="43" cy="13" r="6"/>`, "#6e4a2e", 1.4) +
    `<ellipse cx="32" cy="28" rx="7" ry="6" fill="#c9a67a"/><circle cx="32" cy="25" r="2.4" fill="#231610"/><circle cx="26" cy="20" r="1.8" fill="#231610"/><circle cx="38" cy="20" r="1.8" fill="#231610"/>`,
  boat:
    L(`<path d="M4 30H60C56 48 44 52 32 52C20 52 8 48 4 30Z"/>`, "#a06a3a") +
    `<path d="M10 36H54M16 44H48" stroke="#6b4a2f" stroke-width="2.4"/><path d="M4 30H60" stroke="#d9c79a" stroke-width="4" stroke-linecap="round"/>`,
  column:
    L(`<rect x="22" y="14" width="20" height="36"/>`, "#e3d3a8", 1) +
    L(`<rect x="14" y="6" width="36" height="9" rx="2"/><rect x="14" y="49" width="36" height="9" rx="2"/>`, "#c9b184", 1.4) +
    `<path d="M27 16V48M32 16V48M37 16V48" stroke="#a8925f" stroke-width="2"/>`,
  flowers:
    `<path d="M20 54V32M32 54V20M44 54V34" stroke="#3f7a45" stroke-width="3" stroke-linecap="round"/>` +
    L(`<circle cx="20" cy="28" r="8"/><circle cx="44" cy="30" r="8"/>`, "#e0527a", 1.4) +
    L(`<circle cx="32" cy="17" r="9"/>`, "#f2c14e", 1.4) +
    `<circle cx="20" cy="28" r="2.6" fill="#fff3c4"/><circle cx="44" cy="30" r="2.6" fill="#fff3c4"/><circle cx="32" cy="17" r="3" fill="#a8561d"/>`,
  lilies:
    L(`<path d="M24 20C38 10 52 22 46 34L32 30 40 44C24 48 8 32 24 20Z"/>`, "#4f8f4a", 1) +
    L(`<circle cx="44" cy="46" r="10"/>`, "#5da257", 1) +
    `<path d="M17 52C17 43 25 43 25 52M21 52V44" stroke="#f0a9c4" stroke-width="4" fill="none" stroke-linecap="round"/>`,
  basin:
    L(`<path d="M8 28H56C54 46 44 52 32 52C20 52 10 46 8 28Z"/>`, "#b8763a") +
    L(`<ellipse cx="32" cy="28" rx="24" ry="7"/>`, "#d59a58", 1) +
    `<ellipse cx="32" cy="28" rx="18" ry="4.4" fill="#6fb0d4"/>`,
  pillar:
    L(`<rect x="18" y="8" width="28" height="48" rx="3"/>`, "#c9a86a") +
    `<rect x="24" y="14" width="16" height="36" fill="#e3c88c"/><path d="M28 22H36M32 18V30M27 38H37M27 44H37" stroke="#8a5a32" stroke-width="2.4"/>`,
  obelisk:
    L(`<path d="M24 52L27 14 32 5 37 14 40 52Z"/>`, "#d9b66a") +
    L(`<rect x="17" y="50" width="30" height="8" rx="2"/>`, "#b8955c", 1) +
    `<path d="M29 22H35M29 30H35M29 38H35" stroke="#8a5a32" stroke-width="2.4"/>`,
  grain:
    L(`<path d="M6 52C14 30 24 20 32 20C40 20 50 30 58 52Z"/>`, "#e0b44a") +
    `<path d="M20 44L23 40M30 34L33 30M40 44L43 40M30 46L33 42M24 32L27 28M40 34L43 30" stroke="#8a5a1d" stroke-width="2.6" stroke-linecap="round"/>`,
  stone_block:
    L(`<path d="M8 22L22 12H56V42L42 52H8Z"/>`, "#b9aa8c") +
    L(`<rect x="8" y="22" width="34" height="30"/>`, "#d3c4a4", 1) +
    `<path d="M42 22L56 12" stroke="#8f8164" stroke-width="2.4"/>`,
  camel:
    L(
      `<rect x="14" y="40" width="5" height="18" rx="2"/><rect x="24" y="40" width="5" height="18" rx="2"/><rect x="36" y="40" width="5" height="18" rx="2"/><rect x="44" y="40" width="5" height="18" rx="2"/>`,
      "#b07d3c",
      1
    ) +
    L(`<path d="M10 40C10 30 18 30 22 28C24 16 34 16 38 28C42 30 50 28 50 36C50 46 14 48 10 40Z"/>`, "#cf9a52") +
    L(`<path d="M44 34C50 28 48 14 54 10L62 14 60 20 55 20C55 30 54 38 48 40Z"/>`, "#cf9a52", 1.4) +
    `<circle cx="56" cy="14" r="1.6" fill="#231610"/>`,
  mine_cart:
    L(`<path d="M10 28H54L50 48H14Z"/>`, "#8a6a45", 1.4) +
    L(`<rect x="8" y="24" width="48" height="6" rx="2"/>`, "#6e5236") +
    `<circle cx="20" cy="52" r="5" fill="#4a4a4a"/><circle cx="44" cy="52" r="5" fill="#4a4a4a"/><circle cx="20" cy="52" r="1.6" fill="#bdbdbd"/><circle cx="44" cy="52" r="1.6" fill="#bdbdbd"/>`,
  gold:
    L(`<path d="M8 50L18 34H46L56 50Z"/>`, "#e2b73a", 1.4) +
    L(`<path d="M20 34L26 24H38L44 34Z"/>`, "#f1cd5c") +
    `<path d="M24 44H40" stroke="#b58a1c" stroke-width="2" stroke-linecap="round"/>`,
  mammoth:
    L(`<rect x="14" y="40" width="9" height="16" rx="3"/><rect x="37" y="40" width="9" height="16" rx="3"/>`, "#5e3d28", 1) +
    L(`<path d="M6 36C6 18 22 8 36 14C48 12 58 22 56 36C50 46 20 50 6 36Z"/>`, "#80553a") +
    L(`<path d="M46 30C56 30 56 44 54 54C50 56 47 55 47 52C49 44 46 40 42 38Z"/>`, "#80553a", 1.4) +
    `<path d="M44 38C46 50 54 52 60 44" stroke="#efe3c2" stroke-width="4" stroke-linecap="round" fill="none"/>` +
    `<circle cx="46" cy="24" r="2" fill="#231610"/><path d="M12 30C18 20 28 18 34 20" stroke="rgba(255,255,255,.25)" stroke-width="2" fill="none"/>`,
};
