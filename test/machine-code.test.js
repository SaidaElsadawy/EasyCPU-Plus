"use strict";
// اختبار Machine Code: نقارن الناتج بقيم 8086 المعروفة من دليل Intel
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = vm.createContext({ console, module: { exports: {} } });
['js/assembler.js', 'js/machinecode.js'].forEach(f => {
    const code = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    vm.runInContext(code + '\nthis.__exp = this.__exp || {};' +
        (f.includes('assembler') ? 'this.__exp.A = Assembler;' : 'this.__exp.M = MachineCode;'), ctx);
});
const { A, M } = ctx.__exp;

// يجمّع سطراً واحداً ويرجع الـ hex (أو رسالة الخطأ)
function hexOf(src) {
    const prog = A.assemble('.data\nv db 1\nw dw 2\n.code\n' + src);
    assert.strictEqual(prog.errors.length, 0, src + ' -> ' + JSON.stringify(prog.errors));
    const r = M.generate(prog);
    return r.map(x => x.error ? 'ERR:' + x.error : x.hex).join(' | ');
}

const cases = [
    ['mov ax, 5', 'B8 05 00'], ['mov al, 5', 'B0 05'], ['mov bx, ax', '89 C3'],
    ['add ax, bx', '01 D8'], ['add ax, 5', '83 C0 05'], ['add ax, 1000', '05 E8 03'],
    ['sub cx, 1', '83 E9 01'], ['cmp al, 10', '3C 0A'], ['xor ax, ax', '31 C0'],
    ['inc ax', '40'], ['dec cx', '49'], ['push ax', '50'], ['pop bx', '5B'],
    ['mov [bx], al', '88 07'], ['mov al, [bx+si]', '8A 00'], ['mov ax, [1234h]', 'A1 34 12'],
    ['mov [bx+2], ax', '89 47 02'], ['mov [bp], al', '88 46 00'], ['lea bx, [si+4]', '8D 5C 04'],
    ['int 21h', 'CD 21'], ['out 2, al', 'E6 02'], ['in al, dx', 'EC'], ['mov ds, ax', '8E D8'],
    ['mul bl', 'F6 E3'], ['div bx', 'F7 F3'], ['not ax', 'F7 D0'], ['shl ax, 1', 'D1 E0'],
    ['shl ax, cl', 'D3 E0'], ['test al, 1', 'A8 01'], ['xchg ax, bx', '93'],
    ['nop', '90'], ['ret', 'C3'], ['hlt', 'F4'],
    // قفزات: loop يرجع لنفسه: E2 FE ، jmp لنفسه: EB FE
    ['l: loop l', 'E2 FE'], ['l: jmp l', 'EB FE'], ['l: jne l', '75 FE'],
    // call للأمام: call f (3 بايت) ثم nop(1) ثم f: ret → rel = +1
    ['call f\nnop\nf: ret', 'E8 01 00 | 90 | C3'],
];
let failed = 0;
for (const [src, want] of cases) {
    const got = hexOf(src);
    if (got !== want) { failed++; console.log('  FAIL', src.replace(/\n/g, ' / '), 'got:', got, 'want:', want); }
}
assert.strictEqual(failed, 0, failed + ' case(s) failed');
console.log('  ok  ' + cases.length + ' machine-code encodings match 8086 reference');

// الصيغ غير الموجودة في 8086 الأصلي يجب أن تُعلَّم "غير مدعوم" وليس hex مخترع
assert.ok(hexOf('shl ax, 3').startsWith('ERR:'));
assert.ok(hexOf('push 5').startsWith('ERR:'));
console.log('  ok  unsupported 8086 forms are flagged, not faked');
console.log('\nAll machine-code tests passed');
