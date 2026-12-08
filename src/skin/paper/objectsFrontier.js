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
  mammoth:
    L(`<rect x="14" y="40" width="9" height="16" rx="3"/><rect x="37" y="40" width="9" height="16" rx="3"/>`, "#5e3d28", 1) +
    L(`<path d="M6 36C6 18 22 8 36 14C48 12 58 22 56 36C50 46 20 50 6 36Z"/>`, "#80553a") +
    L(`<path d="M46 30C56 30 56 44 54 54C50 56 47 55 47 52C49 44 46 40 42 38Z"/>`, "#80553a", 1.4) +
    `<path d="M44 38C46 50 54 52 60 44" stroke="#efe3c2" stroke-width="4" stroke-linecap="round" fill="none"/>` +
    `<circle cx="46" cy="24" r="2" fill="#231610"/><path d="M12 30C18 20 28 18 34 20" stroke="rgba(255,255,255,.25)" stroke-width="2" fill="none"/>`,
};
