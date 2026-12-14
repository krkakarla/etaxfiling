// Run with: node tests/taxprojector.test.js
const assert = require('node:assert');
const { computeTax } = require('../js/Taxprojector.js');

const newTax = (gross) => computeTax({ grossSalary: gross }).newRegime.total;
const oldTax = (gross, extra) => computeTax(Object.assign({ grossSalary: gross }, extra)).oldRegime.total;

// New regime: nil tax up to 12L taxable (12.75L salary) thanks to the 87A rebate
assert.strictEqual(newTax(1275000), 0);
// Marginal relief just above 12L: tax limited to the income above 12L, plus cess
assert.strictEqual(newTax(1285000), 10400);
assert.strictEqual(newTax(1300000), 26000);
// 24L taxable: 3,00,000 + 4% cess
assert.strictEqual(newTax(2475000), 312000);
// Surcharge marginal relief just above 50L
assert.strictEqual(computeTax({ grossSalary: 5085000 }).newRegime.surcharge, 7000);

// Old regime
assert.strictEqual(oldTax(1050000), 117000);           // 10L taxable
assert.strictEqual(oldTax(550000), 0);                 // 5L taxable, rebate
assert.strictEqual(oldTax(560000), 15080);             // no marginal relief in old regime
assert.strictEqual(oldTax(1050000, { ageGroup: 'super' }), 104000);
// Deduction caps: 80C at 1.5L, home loan interest at 2L
assert.strictEqual(computeTax({ grossSalary: 1500000, sec80C: 300000, homeLoanInterest: 500000 })
    .oldRegime.taxableIncome, 1100000);
// Home loan interest is not deductible in the new regime
assert.strictEqual(computeTax({ grossSalary: 1500000, homeLoanInterest: 200000 }).newRegime.taxableIncome, 1425000);

console.log('All tax projector tests passed');
