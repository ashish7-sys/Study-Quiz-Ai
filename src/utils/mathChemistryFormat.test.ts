import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMathAndChemistry } from './mathChemistryFormat.ts';

test('converts math powers, negative exponents, variables, and units to Unicode superscripts', () => {
  assert.equal(formatMathAndChemistry('x^2 + y^2 = r^2'), 'x² + y² = r²');
  assert.equal(formatMathAndChemistry('(a + b)^2 = a^2 + 2ab + b^2'), '(a + b)² = a² + 2ab + b²');
  assert.equal(formatMathAndChemistry('g = 9.8 m/s^2 and volume is 5 cm^3'), 'g = 9.8 m/s² and volume is 5 cm³');
  assert.equal(formatMathAndChemistry('10^-3 and 6.022 \\times 10^{23}'), '10⁻³ and 6.022 × 10²³');
  assert.equal(formatMathAndChemistry('x^(n+1) = x^n \\cdot x'), 'xⁿ⁺¹ = xⁿ · x');
  assert.equal(formatMathAndChemistry('90^\\circ or 37^oC'), '90° or 37°C');
});

test('converts chemical formulas, equations, hydrates, and ions to proper subscripts and superscripts', () => {
  assert.equal(formatMathAndChemistry('H2O is water and CO2 is carbon dioxide.'), 'H₂O is water and CO₂ is carbon dioxide.');
  assert.equal(formatMathAndChemistry('H2SO4 + 2NaOH -> Na2SO4 + 2H2O'), 'H₂SO₄ + 2NaOH → Na₂SO₄ + 2H₂O');
  assert.equal(formatMathAndChemistry('6CO2 + 6H2O -> C6H12O6 + 6O2'), '6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂');
  assert.equal(formatMathAndChemistry('Ca(OH)2, Al2(SO4)3, (NH4)2SO4, NaHCO3'), 'Ca(OH)₂, Al₂(SO₄)₃, (NH₄)₂SO₄, NaHCO₃');
  assert.equal(formatMathAndChemistry('CuSO4.5H2O and Na2CO3.10H2O and CaSO4.1/2H2O'), 'CuSO₄·5H₂O and Na₂CO₃·10H₂O and CaSO₄·½H₂O');
  assert.equal(formatMathAndChemistry('Ca^2+, Fe^3+, SO4^2-, NH4^+, Cl^-, OH^-'), 'Ca²⁺, Fe³⁺, SO₄²⁻, NH₄⁺, Cl⁻, OH⁻');
  assert.equal(formatMathAndChemistry('2H2 + O2 -> 2H2O and N2 + 3H2 <=> 2NH3'), '2H₂ + O₂ → 2H₂O and N₂ + 3H₂ ⇌ 2NH₃');
});

test('converts inline LaTeX expressions cleanly without leaving raw dollar signs or backslashes', () => {
  assert.equal(
    formatMathAndChemistry('Formula: $x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$'),
    'Formula: x = (-b ± √(b² - 4ac))/(2a)'
  );
  assert.equal(
    formatMathAndChemistry('KE = $\\frac{1}{2}mv^2$, $\\theta = 60^\\circ$, $\\pi r^2$'),
    'KE = ½mv², θ = 60°, π r²'
  );
  assert.equal(
    formatMathAndChemistry('जल का सूत्र $\\text{H}_2\\text{O}$ और सल्फ्यूरिक अम्ल $\\text{H}_2\\text{SO}_4$ है।'),
    'जल का सूत्र H₂O और सल्फ्यूरिक अम्ल H₂SO₄ है।'
  );
});

test('does not corrupt normal text, class names, question numbers, codes, or URLs', () => {
  assert.equal(
    formatMathAndChemistry('Class 10 Bihar Board Q1 Q2 B2 C1 3D 5G MP3 COVID-19 H1N1 Gemini 3.8 Gemma 4'),
    'Class 10 Bihar Board Q1 Q2 B2 C1 3D 5G MP3 COVID-19 H1N1 Gemini 3.8 Gemma 4'
  );
  assert.equal(
    formatMathAndChemistry('Price is $50 and visit https://example.com/v2/test_id?x=2'),
    'Price is $50 and visit https://example.com/v2/test_id?x=2'
  );
  assert.equal(
    formatMathAndChemistry('x_1 + x_2 and a_n but keep user_name unchanged'),
    'x₁ + x₂ and aₙ but keep user_name unchanged'
  );
});
