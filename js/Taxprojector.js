/*
 * Tax projector: compares income tax under the old and new regimes for a
 * salaried resident individual.
 *
 * Rules for FY 2025-26 (AY 2026-27); Budget 2026 kept the same slabs for
 * FY 2026-27.
 *   New regime (sec 115BAC): standard deduction 75,000; slabs 0-4L nil,
 *   4-8L 5%, 8-12L 10%, 12-16L 15%, 16-20L 20%, 20-24L 25%, above 24L 30%;
 *   rebate u/s 87A up to 60,000 when taxable income <= 12L, with marginal
 *   relief just above 12L; surcharge capped at 25%.
 *   Old regime: standard deduction 50,000; basic exemption 2.5L (3L for
 *   60-79, 5L for 80+); 5% / 20% / 30% slabs; rebate up to 12,500 when
 *   taxable income <= 5L; surcharge up to 37%.
 *   Both: surcharge 10% above 50L, 15% above 1Cr, 25% above 2Cr, 37% above
 *   5Cr (old regime only), with marginal relief; 4% health & education cess.
 */
(function (root) {
    'use strict';

    var LIMITS = {
        sec80C: 150000,
        sec80CCD1B: 50000,
        homeLoanInterest: 200000 // sec 24(b), self-occupied property, old regime only
    };

    var NEW_SLABS = [
        [400000, 0], [800000, 0.05], [1200000, 0.10], [1600000, 0.15],
        [2000000, 0.20], [2400000, 0.25], [Infinity, 0.30]
    ];

    function oldSlabs(ageGroup) {
        var exempt = ageGroup === 'super' ? 500000 : ageGroup === 'senior' ? 300000 : 250000;
        var slabs = [[exempt, 0]];
        if (exempt < 500000) slabs.push([500000, 0.05]);
        slabs.push([1000000, 0.20], [Infinity, 0.30]);
        return slabs;
    }

    function slabTax(income, slabs) {
        var tax = 0, lower = 0;
        for (var i = 0; i < slabs.length && income > lower; i++) {
            var upper = slabs[i][0];
            tax += (Math.min(income, upper) - lower) * slabs[i][1];
            lower = upper;
        }
        return tax;
    }

    function surchargeRate(income, regime) {
        if (income > 50000000) return regime === 'new' ? 0.25 : 0.37;
        if (income > 20000000) return 0.25;
        if (income > 10000000) return 0.15;
        if (income > 5000000) return 0.10;
        return 0;
    }

    // Tax plus surcharge, limited so that crossing a surcharge threshold never
    // costs more than the income earned above it (marginal relief).
    function taxWithSurcharge(income, slabs, regime) {
        var base = slabTax(income, slabs);
        var rate = surchargeRate(income, regime);
        var total = base * (1 + rate);
        if (rate > 0) {
            var thresholds = [5000000, 10000000, 20000000, 50000000];
            var threshold = 0;
            for (var i = 0; i < thresholds.length; i++) {
                if (income > thresholds[i]) threshold = thresholds[i];
            }
            var atThreshold = slabTax(threshold, slabs) * (1 + surchargeRate(threshold, regime));
            total = Math.min(total, atThreshold + (income - threshold));
        }
        return { tax: base, surcharge: total - base };
    }

    function clamp(value, max) {
        value = Math.max(0, Number(value) || 0);
        return max === undefined ? value : Math.min(value, max);
    }

    function finish(taxable, slabs, regime, rebateLimit, maxRebate, reliefAbove) {
        var t = taxWithSurcharge(taxable, slabs, regime);
        var tax = t.tax, rebate = 0;
        if (taxable <= rebateLimit) {
            rebate = Math.min(tax, maxRebate);
        } else if (reliefAbove && tax > taxable - rebateLimit) {
            // New regime marginal relief: tax cannot exceed income above 12L.
            rebate = tax - (taxable - rebateLimit);
        }
        var afterRebate = tax - rebate;
        var surcharge = afterRebate > 0 ? t.surcharge : 0;
        var cess = (afterRebate + surcharge) * 0.04;
        return {
            taxableIncome: taxable,
            slabTax: Math.round(tax),
            rebate: Math.round(rebate),
            surcharge: Math.round(surcharge),
            cess: Math.round(cess),
            total: Math.round((afterRebate + surcharge + cess) / 10) * 10 // sec 288B
        };
    }

    function computeTax(input) {
        var gross = clamp(input.grossSalary);
        var ccd2 = clamp(input.sec80CCD2);

        var oldDeductions = clamp(input.hraExemption) + clamp(input.sec80C, LIMITS.sec80C) +
            clamp(input.sec80CCD1B, LIMITS.sec80CCD1B) + ccd2 + clamp(input.sec80D) +
            clamp(input.sec80EEA) + clamp(input.homeLoanInterest, LIMITS.homeLoanInterest) + 50000;
        var oldTaxable = Math.max(0, gross - oldDeductions);

        // New regime allows only the standard deduction and employer NPS (80CCD(2)).
        var newTaxable = Math.max(0, gross - 75000 - ccd2);

        return {
            oldRegime: finish(oldTaxable, oldSlabs(input.ageGroup), 'old', 500000, 12500, false),
            newRegime: finish(newTaxable, NEW_SLABS, 'new', 1200000, 60000, true)
        };
    }

    root.computeTax = computeTax;
    if (typeof module !== 'undefined' && module.exports) module.exports = { computeTax: computeTax };
})(typeof window !== 'undefined' ? window : this);

function formatRupees(amount) {
    return '₹' + Number(amount).toLocaleString('en-IN');
}

function TAXCAL() {
    function val(id) {
        var el = document.getElementById(id);
        return el ? el.value : 0;
    }
    var age = document.getElementById('taxAgeGroup');
    var result = computeTax({
        grossSalary: val('basicsalarysec'),
        hraExemption: val('HRAAllowancesec'),
        sec80C: val('80CDeduction'),
        sec80CCD1B: val('80CCDDeduction'),
        sec80CCD2: val('80CCD2Deduction'),
        sec80D: val('80DDeduction'),
        sec80EEA: val('80EEADeduction'),
        homeLoanInterest: val('Homeloaninterest'),
        ageGroup: age ? age.value : 'below60'
    });

    var out = document.getElementById('taxResult');
    if (!out) {
        alert('Old regime: ' + formatRupees(result.oldRegime.total) +
            ', New regime: ' + formatRupees(result.newRegime.total));
        return;
    }

    var o = result.oldRegime, n = result.newRegime;
    var rows = [
        ['Taxable income', o.taxableIncome, n.taxableIncome],
        ['Tax on slabs', o.slabTax, n.slabTax],
        ['Less: rebate u/s 87A', o.rebate, n.rebate],
        ['Add: surcharge', o.surcharge, n.surcharge],
        ['Add: cess (4%)', o.cess, n.cess]
    ];
    var html = '<div class="table-responsive"><table class="table table-sm table-bordered mb-2"><caption class="visually-hidden">Tax comparison</caption>' +
        '<thead><tr><th scope="col"></th><th scope="col">Old regime</th><th scope="col">New regime</th></tr></thead><tbody>';
    rows.forEach(function (r) {
        html += '<tr><th scope="row">' + r[0] + '</th><td>' + formatRupees(r[1]) + '</td><td>' + formatRupees(r[2]) + '</td></tr>';
    });
    html += '<tr class="table-light fw-bold"><th scope="row">Total tax payable</th><td>' + formatRupees(o.total) +
        '</td><td>' + formatRupees(n.total) + '</td></tr></tbody></table></div>';

    var diff = Math.abs(o.total - n.total);
    var verdict = diff === 0 ? 'Both regimes give the same tax.' :
        (o.total < n.total ? 'The old regime' : 'The new regime') + ' saves you ' + formatRupees(diff) + '.';
    html += '<p class="mb-1"><strong>' + verdict + '</strong></p>' +
        '<p class="small text-muted mb-0">Estimate for salary income only, FY 2025-26 and FY 2026-27 rates. ' +
        'Contact us for a detailed review before filing.</p>';

    out.innerHTML = html;
    out.hidden = false;
}
