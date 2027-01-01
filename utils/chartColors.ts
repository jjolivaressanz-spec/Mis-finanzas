/**
 * Paleta cromática de 16 colores de alto contraste ordenada para maximizar la
 * separación entre porciones adyacentes (alternando tonos fríos y cálidos).
 */
export interface ChartColor {
  hex: string;
  rgb: [number, number, number];
}

export const CATEGORY_CHART_PALETTE: ChartColor[] = [
  { hex: '#007AFF', rgb: [0, 122, 255] },    // Azul vivo
  { hex: '#F97316', rgb: [249, 115, 22] },   // Naranja
  { hex: '#10B981', rgb: [16, 185, 129] },   // Verde esmeralda
  { hex: '#E11D48', rgb: [225, 29, 72] },    // Rojo carmesí
  { hex: '#8B5CF6', rgb: [139, 92, 246] },   // Violeta
  { hex: '#EAB308', rgb: [234, 179, 8] },    // Amarillo oro
  { hex: '#06B6D4', rgb: [6, 182, 212] },    // Cian turquesa
  { hex: '#EC4899', rgb: [236, 72, 153] },   // Fucsia / Magenta
  { hex: '#84CC16', rgb: [132, 204, 22] },   // Verde lima
  { hex: '#92400E', rgb: [146, 64, 14] },    // Marrón terracota
  { hex: '#4F46E5', rgb: [79, 70, 229] },    // Índigo profundo
  { hex: '#14B8A6', rgb: [20, 184, 166] },   // Verde azulado (teal)
  { hex: '#FB7185', rgb: [251, 113, 133] },  // Coral
  { hex: '#64748B', rgb: [100, 116, 139] },  // Gris pizarra
  { hex: '#A855F7', rgb: [168, 85, 247] },   // Orquídea
  { hex: '#B45309', rgb: [180, 83, 9] },     // Ámbar oscuro
];

export const CATEGORY_CHART_HEX: string[] = CATEGORY_CHART_PALETTE.map((c) => c.hex);
export const CATEGORY_CHART_RGB: [number, number, number][] = CATEGORY_CHART_PALETTE.map(
  (c) => c.rgb
);
