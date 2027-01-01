/** JUVENILES: retratos estilo anime (/public/portraits/p_NNN.png). Clasificados por rasgos:
 *  A = piel oscura, J = rasgos asiáticos, L = latino/mestizo, E = europeo de piel clara,
 *  X = mediterráneo / piel clara-media (mixto). OLDER = con barba/bigote/tatuaje (no se usan en juveniles). */
export const YOUTH_GROUPS: Record<'A'|'J'|'L'|'E'|'X', number[]> = {
  A: [20,45,52,58,67,71,73,80,84,95,98,105,111,113,114,115,116,117,118,119,120,121,122,123,124,125,126,127,128,129,130,132,133,138,142],
  J: [6,11,24,26,28,54,68,70,86],
  L: [2,4,5,7,9,10,12,13,14,15,16,17,18,21,22,23,25,27,30,31,32,33,34,35,37,39,40,42,43,46,47,48,53,55,60,61,64,65,66,75,77,78,81,82,85,87,88,89,90,91,92,93,96,97,100,103,106,108,112,131,134,135,136,137,139,140,141,143,144],
  E: [3,19,29,36,41,51,72,74,83,99,110],
  X: [1,8,38,44,49,50,56,57,59,62,63,69,76,79,94,101,102,104,107,109],
};
export const YOUTH_OLDER: number[] = [90,96,101,102,107,111,122,138,143,144];
