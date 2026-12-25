/* Utensílios e equipamentos: desenho de cada tipo (só aparência), para quem regista reconhecer o tipo certo.
   Todo o desenho é texto fixo deste ficheiro; da base de dados vem só o nome do desenho. */
(function () {
'use strict';
// M: meia figura (lado direito, eixo em x=24), espelhada sozinha. Quadro de 48 x 64.
const M = {
  'taca-tinto': 'M24 8H33C36 16 38 24 34 31C31.5 35.5 28 37 24 37V56H34',
  'taca-branco': 'M24 12H31C33 19 34 26 31.5 31C30 34.5 27 36 24 36V56H33',
  'taca-agua': 'M24 12H36C36.5 20 36 28 33 34C30.5 39 27 42 24 42V56H34',
  'flute': 'M24 4H29C30 14 30.5 26 28.5 33C27.5 37 26 39 24 39V56H32',
  'coupe': 'M24 16H39C39 22 32 28 24 28V56H33',
  'martini': 'M24 12H40L24 30V56H34',
  'margarita': 'M24 12H41C40 17 36 19.5 30.5 20.5C30.5 24.5 28 27.5 24 27.5V56H34',
  'hurricane': 'M24 5H32C31 9 29.5 12 29.5 15C29.5 19 34 23 34 29C34 36 28 41 26 46C25.5 48 25 49 24 49V56H33',
  'highball': 'M24 8H32L31 56H24M24 51.5H31.1',
  'rocks': 'M24 30H35L33.5 56H24M24 51H33.8',
  'copo-agua': 'M24 18H34L31 56H24M24 52H31.3',
  'shot': 'M24 38H30L28.5 56H24M24 51H28.9',
  'balao': 'M24 6H35C39 13 40 23 37 30C34 36.5 29 40 24 40V56H34',
  'snifter': 'M24 20H31C34 26 38 32 37 39C36 45 30 48 24 48V56H34',
  'calice': 'M24 26H29.5C30.5 31 31 36 29 40C27.8 42.5 26 43.5 24 43.5V56H31',
  'cerveja': 'M24 6H34L29.5 56H24M24 52H29.9',
  'decantador': 'M24 6H27V20C27 26 40 38 40 48C40 53 36 56 32 56H24',
  'garfo': 'M30 6V16C30 21 26.5 22.5 25.6 26V55C25.6 57.5 24.8 58.5 24 58.5M26 6V18',
  'garfo-peixe': 'M30.5 9V17C30.5 23 26.5 24.5 26 29V55C26 57.5 25 58.5 24 58.5M24 9V19',
  'colher': 'M24 5C28.5 5 31 10.5 31 16C31 21.5 28.5 25.5 25.6 27V55C25.6 57.5 24.8 58.5 24 58.5',
  'cocteleira': 'M24 6H26.5V10.5C30 11.5 32 14.5 32 18.5H24M32 18.5L30 54.5C29.9 55.6 29 56 28 56H24',
  'doseador': 'M24 10H33L26 32L31 54H24',
  'balde': 'M24 20H38L35.5 54H24M38 20C38 13 32 9 24 9',
  'tacho': 'M24 20H38V46C38 49 36.5 50 34 50H24M38 27H43.5',
  'cloche': 'M24 22C33 22 40 31 40 44H44M24 44H40M24 15C25.6 15 26.5 16 26.5 17.2C26.5 18.5 25.6 19.4 24 19.4V22'
};
// F: figura inteira, para o que não é simétrico.
const F = {
  'caneca': '<path d="M13 12H31V55H13ZM31 21H36C39 21 40 23 40 26V40C40 43 39 45 36 45H31M19 20V47M25 20V47"/>',
  'caneca-cobre': '<path d="M13 26H33L31.5 54H14.5ZM32.7 31H37C40 31 41 33 41 36V41C41 44 40 46 37 46H32"/>',
  'caneca-louca': '<path d="M12 18H32V46C32 48 31 49 29 49H15C13 49 12 48 12 46ZM32 24H36C39 24 40 26 40 29V35C40 38 39 40 36 40H32"/>',
  'jarro': '<path d="M16 10H32L34 56H14ZM16 10L12 8M33 18H38C41 18 42 20 42 24V36C42 40 40 42 37 42H33.5"/>',
  'faca': '<path d="M27 6C22.5 8 20 13 20 19V34H27ZM21.5 34V55C21.5 57 22.6 58.5 24.2 58.5C25.8 58.5 27 57 27 55V34"/>',
  'faca-serra': '<path d="M27 5L21 13L22.5 16L21 19L22.5 22L21 25L22.5 28L21 31V34H27ZM21.5 34V55C21.5 57 22.6 58.5 24.2 58.5C25.8 58.5 27 57 27 55V34"/>',
  'faca-peixe': '<path d="M24 5C29.5 9 30.5 16 30.5 22C30.5 26 29 28 27 29V34H21.5V30C19.5 26 19 16 24 5ZM21.5 34V55C21.5 57 22.6 58.5 24.2 58.5C25.8 58.5 27 57 27 55V34"/>',
  'faca-chefe': '<path d="M30 6C30 6 16 20 16 36H30ZM24 36V55C24 57 25.2 58.5 27 58.5C28.8 58.5 30 57 30 55V36"/>',
  'pinca': '<path d="M19 6L22.5 50C22.8 54 25.2 54 25.5 50L29 6M21 28H27"/>',
  'concha': '<path d="M31 6V36M31 36C31 44 27 49 21.5 49C16 49 12 44 12 38H31"/>',
  'prato-raso': '<ellipse cx="24" cy="34" rx="21" ry="10"/><ellipse cx="24" cy="34.5" rx="13" ry="5.5"/>',
  'prato-fundo': '<ellipse cx="24" cy="29" rx="21" ry="8"/><ellipse cx="24" cy="30" rx="11" ry="3.6"/><path d="M3.5 31C6 42 14 46 24 46C34 46 42 42 44.5 31"/>',
  'prato-massa': '<ellipse cx="24" cy="30" rx="21" ry="9"/><ellipse cx="24" cy="31" rx="8" ry="3.2"/><path d="M8 37C11 43 17 45.5 24 45.5C31 45.5 37 43 40 37"/>',
  'tigela': '<ellipse cx="24" cy="24" rx="17" ry="6"/><path d="M7 24C7 38 15 47 24 47C33 47 41 38 41 24M19 47V50H29V47"/>',
  'travessa-oval': '<ellipse cx="24" cy="34" rx="22" ry="8"/><ellipse cx="24" cy="34.3" rx="15" ry="4.6"/>',
  'travessa-rect': '<rect x="3" y="24" width="42" height="20" rx="4"/><rect x="8" y="28" width="32" height="12" rx="2"/>',
  'tabua': '<rect x="5" y="22" width="30" height="24" rx="3"/><path d="M35 31H42C44 31 45 32.5 45 34C45 35.5 44 37 42 37H35"/>',
  'chavena': '<path d="M12 24H32C32 34 29 40 22 40C15 40 12 34 12 24ZM32 27H35C38.5 27 38.5 34 34 34H31"/><ellipse cx="22" cy="45" rx="17" ry="4"/>',
  'individual': '<rect x="4" y="20" width="40" height="26" rx="3"/><ellipse cx="24" cy="33" rx="9" ry="7"/>',
  'menu': '<path d="M12 10H34C35.5 10 36 10.8 36 12V52C36 53.5 35.5 54 34 54H12ZM17 20H30M17 27H30M17 34H26"/>',
  'placa': '<path d="M14 14H34V36H14ZM24 36V50M16 50H32M21 22H27M21 28H27"/>',
  'galheteiro': '<path d="M14 26V46H22V26L20 22V16H16V22ZM26 26V46H34V26L32 22V16H28V22ZM10 46H38"/>',
  'bandeja': '<rect x="6" y="26" width="36" height="20" rx="4"/><path d="M6 32C2 32 2 40 6 40M42 32C46 32 46 40 42 40"/>',
  'saca-rolhas': '<path d="M14 12H34M24 12V22C20 24 28 27 24 29C20 31 28 34 24 36C20 38 28 41 24 43C22 44 24.5 46.5 24 50"/>',
  'frigideira': '<path d="M4 30H30C30 37 27 41 21 41H13C7 41 4 37 4 30ZM30 32L45 27"/>',
  'caixa': '<rect x="7" y="24" width="34" height="24" rx="3"/><path d="M5 24H43V19C43 17.5 42 17 40.5 17H7.5C6 17 5 17.5 5 19Z"/>',
  'frio': '<rect x="11" y="6" width="26" height="50" rx="3"/><path d="M11 24H37M16 13V19M16 30V40"/>',
  'fogao': '<rect x="7" y="12" width="34" height="42" rx="3"/><path d="M7 24H41M15 18H15.1M24 18H24.1M33 18H33.1"/><rect x="13" y="30" width="22" height="16" rx="2"/>',
  'cafe': '<path d="M9 10H39V22H9ZM13 22V54H35V22M20 22V27M28 22V27M18 54H30"/><path d="M19 38H29V44C29 46 28 47 26 47H22C20 47 19 46 19 44Z"/>',
  'ecra': '<rect x="5" y="14" width="38" height="26" rx="3"/><path d="M18 50H30M24 40V50"/>',
  'tablet': '<rect x="11" y="8" width="26" height="46" rx="4"/><path d="M22 49H26"/>',
  'impressora': '<path d="M13 22V10H35V22M9 22H39V42H34M14 42H9M14 36H34V54H14ZM18 43H30M18 48H26"/>',
  'caixa-eq': '<rect x="6" y="20" width="36" height="24" rx="3"/><path d="M12 32H19M26 32H26.1M31 32H31.1M36 32H36.1"/>',
  'balcao': '<path d="M4 22H44V28H4ZM8 28V54M40 28V54M8 40H40"/>'
};
const ESC = { p: 0.78, pp: 0.62 };  // tamanhos mais pequenos do mesmo desenho (sobremesa, café)
function svg(chave, cls) {
  const partes = String(chave || '').split(':'), k = partes[0], e = ESC[partes[1]]; let d;
  if (Object.prototype.hasOwnProperty.call(M, k)) d = '<path d="' + M[k] + '"/><path d="' + M[k] + '" transform="matrix(-1 0 0 1 48 0)"/>';
  else if (Object.prototype.hasOwnProperty.call(F, k)) d = F[k];
  else return '';
  if (e) d = '<g transform="translate(24 34) scale(' + e + ') translate(-24 -34)" stroke-width="' + (2 / e).toFixed(2) + '">' + d + '</g>';
  return '<svg class="' + (cls === 'ut-forma g' ? 'ut-forma g' : 'ut-forma') + '" viewBox="0 0 48 64" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
}
window.UT_FORMAS = { svg: svg, tem: function (c) { const k = String(c || '').split(':')[0]; return Object.prototype.hasOwnProperty.call(M, k) || Object.prototype.hasOwnProperty.call(F, k); }, nomes: function () { return Object.keys(M).concat(Object.keys(F)); } };
})();
