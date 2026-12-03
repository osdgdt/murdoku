// Paper-cut artwork for the car (viewBox 0 0 64 64, same recipe as objectsSea.js): two halves seen from above that meet on the
// edge between two cells, so each is cut flat on that edge and fills its cell. Both are drawn facing NORTH (the front up, the back
// down); the board turns each half to where its car really faces.
import { SHADOW_FILTER_ID } from "./defs.js";

const L = (shape, fill, dy = 1) =>
  `<g><g transform="translate(0 ${dy})" fill="rgba(40,25,10,.3)" filter="url(#${SHADOW_FILTER_ID})">${shape}</g><g fill="${fill}">${shape}</g></g>`;

export const CAR_OBJECT_ART = {
  // the front: bonnet, headlights, windscreen and the front seats
  car_front:
    L(`<rect x="7" y="22" width="7" height="16" rx="2.5"/><rect x="50" y="22" width="7" height="16" rx="2.5"/>`, "#2f3340", 0) +
    L(`<path d="M12 64V26Q12 12 26 10H38Q52 12 52 26V64Z"/>`, "#c8453a") +
    L(`<path d="M18 36Q32 31 46 36L49 50H15Z"/>`, "#9fd3ee", 1) +
    `<path d="M32 12V30" stroke="#a63328" stroke-width="2"/>` +
    `<circle cx="19" cy="17" r="3.2" fill="#ffe27a"/><circle cx="45" cy="17" r="3.2" fill="#ffe27a"/>` +
    L(`<rect x="14" y="52" width="36" height="12" rx="2"/>`, "#e9d3b0", 0),
  // the back: seats, rear window, boot and tail lights
  car_back:
    L(`<rect x="7" y="26" width="7" height="16" rx="2.5"/><rect x="50" y="26" width="7" height="16" rx="2.5"/>`, "#2f3340", 0) +
    L(`<path d="M12 0V38Q12 52 26 54H38Q52 52 52 38V0Z"/>`, "#c8453a") +
    L(`<rect x="14" y="0" width="36" height="12" rx="2"/>`, "#e9d3b0", 0) +
    L(`<path d="M15 14H49L46 28Q32 33 18 28Z"/>`, "#9fd3ee", 1) +
    `<rect x="19" y="36" width="26" height="12" rx="3" fill="#a63328"/>` +
    `<rect x="15" y="46" width="7" height="4" rx="1.5" fill="#ffd9d0"/><rect x="42" y="46" width="7" height="4" rx="1.5" fill="#ffd9d0"/>`,
};
