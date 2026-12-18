"use strict";

// =====================================================================
// NEW FEATURE: Machine Code Viewer (عارض الكود الآلي)
// ---------------------------------------------------------------------
// الشرح: هذا الملف يحوّل كل تعليمة Assembly إلى البايتات الحقيقية
// (Hex) التي يفهمها معالج 8086، وفقاً لجدول ترميز Intel الرسمي.
// لا توجد أي قيم عشوائية: كل تعليمة تُرمَّز بقاعدة معروفة، وإذا كانت
// الصيغة غير مدعومة نعرض "غير مدعوم" مع السبب بدل اختراع رقم.
// يُستدعى بعد الضغط على Assemble من ui.js عبر MachineCode.generate().
// =====================================================================

const MachineCode = (() => {

    // ---------------- جداول أكواد المسجلات (من دليل Intel) ----------------

    // أكواد المسجلات 8-bit في حقل reg/rm (3 بت)
    const REG8 = { al: 0, cl: 1, dl: 2, bl: 3, ah: 4, ch: 5, dh: 6, bh: 7 };
    // أكواد المسجلات 16-bit
    const REG16 = { ax: 0, cx: 1, dx: 2, bx: 3, sp: 4, bp: 5, si: 6, di: 7 };
    // أكواد مسجلات المقاطع (Segment Registers)
    const SREG = { es: 0, cs: 1, ss: 2, ds: 3 };
    // بايت بادئة تجاوز المقطع (Segment Override Prefix)
    const SEG_PREFIX = { es: 0x26, cs: 0x2E, ss: 0x36, ds: 0x3E };

    // التعليمات الحسابية/المنطقية الثنائية: [الكود الأساسي, رقم /n في التعليمات الفورية]
    const ALU = {
        add: [0x00, 0], or: [0x08, 1], and: [0x20, 4],
        sub: [0x28, 5], xor: [0x30, 6], cmp: [0x38, 7]
    };

    // تعليمات القفز الشرطي (rel8) — كل واحدة لها كود واحد
    const JCC = {
        jo: 0x70, jno: 0x71,
        jb: 0x72, jc: 0x72, jae: 0x73, jnc: 0x73,
        je: 0x74, jz: 0x74, jne: 0x75, jnz: 0x75,
        jbe: 0x76, jna: 0x76, ja: 0x77, jnbe: 0x77,
        js: 0x78, jns: 0x79,
        jl: 0x7C, jnge: 0x7C, jge: 0x7D, jnl: 0x7D,
        jle: 0x7E, jng: 0x7E, jg: 0x7F, jnle: 0x7F
    };
    // تعليمات LOOP (rel8)
    const LOOPS = { loopne: 0xE0, loopnz: 0xE0, loope: 0xE1, loopz: 0xE1, loop: 0xE2 };

    // تعليمات بدون معاملات: كل واحدة بايت واحد
    const SIMPLE = {
        nop: 0x90, cbw: 0x98, cwd: 0x99, lahf: 0x9F, sahf: 0x9E, xlatb: 0xD7,
        stc: 0xF9, clc: 0xF8, cmc: 0xF5, std: 0xFD, cld: 0xFC, cli: 0xFA, sti: 0xFB,
        hlt: 0xF4, ret: 0xC3, iret: 0xCF,
        movsb: 0xA4, cmpsb: 0xA6, lodsb: 0xAC, stosb: 0xAA, scasb: 0xAE,
        rep: 0xF3, repe: 0xF3, repz: 0xF3, repne: 0xF2, repnz: 0xF2
    };

    // تعليمات المجموعة F6/F7 ذات المعامل الواحد: رقم /n
    const GROUP_F6F7 = { not: 2, neg: 3, mul: 4, div: 6 };
    // تعليمات الإزاحة (Shift/Rotate): رقم /n
    const SHIFTS = { rol: 0, ror: 1, shl: 4, shr: 5 };

    // ---------------- دوال مساعدة صغيرة ----------------

    // خطأ "غير مدعوم": نرميه ونلتقطه في encodeOne فيظهر السبب للمستخدم
    function unsupported(reason) {
        const e = new Error(reason);
        e.isUnsupported = true;
        throw e;
    }

    // بايت منخفض وبايت مرتفع لقيمة 16 بت (Little-Endian: الأصغر أولاً)
    const lo = v => v & 0xFF;
    const hi = v => (v >> 8) & 0xFF;

    // هل القيمة تدخل في 8 بت مع إشارة (-128..127)؟ تُستخدم لاختيار 83 /n
    function fitsSigned8(v16) {
        const s = (v16 & 0x8000) ? (v16 & 0xFFFF) - 0x10000 : (v16 & 0xFFFF);
        return s >= -128 && s <= 127;
    }

    const isReg = o => o && o.type === 'register';
    const isReg8 = o => isReg(o) && o.size === 8;
    const isReg16 = o => isReg(o) && o.size === 16 && REG16[o.reg] !== undefined;
    const isSreg = o => isReg(o) && SREG[o.reg] !== undefined;
    const isImm = o => o && o.type === 'immediate';
    const isMem = o => o && ['memory_direct', 'memory_reg', 'memory_reg_disp',
        'memory_reg2', 'memory_reg2_disp'].includes(o.type);

    // ---------------- بناء بايت ModR/M ----------------
    // الصيغة: [mod (2 بت)] [reg (3 بت)] [rm (3 بت)]
    // regField: رقم المسجل (أو رقم /n). rmOp: المعامل الذي يذهب في rm (مسجل أو ذاكرة).
    // يرجع مصفوفة بايتات: [prefix?] لا — الـ prefix يُضاف خارجياً، هنا ModRM + الإزاحة فقط.
    function modrm(regField, rmOp) {
        if (isReg(rmOp)) {
            const code = rmOp.size === 8 ? REG8[rmOp.reg] : REG16[rmOp.reg];
            if (code === undefined) unsupported('المسجل ' + rmOp.reg.toUpperCase() + ' لا يُستخدم هنا');
            return [0xC0 | (regField << 3) | code];
        }

        // رقم rm للعناوين المبنية على مسجلات القاعدة والفهرس
        const BASE_RM = { si: 4, di: 5, bp: 6, bx: 7 };
        const PAIR_RM = { 'bx+si': 0, 'bx+di': 1, 'bp+si': 2, 'bp+di': 3 };

        if (rmOp.type === 'memory_direct') {
            // mod=00, rm=110 تعني عنوان مباشر 16 بت
            return [(regField << 3) | 0x06, lo(rmOp.address), hi(rmOp.address)];
        }

        let rm, disp = 0, hasDisp = false;
        if (rmOp.type === 'memory_reg' || rmOp.type === 'memory_reg_disp') {
            rm = BASE_RM[rmOp.reg];
            if (rm === undefined) unsupported('[' + rmOp.reg + '] ليس عنواناً صالحاً في 8086');
            if (rmOp.type === 'memory_reg_disp') { disp = rmOp.disp; hasDisp = true; }
        } else {
            // memory_reg2 / memory_reg2_disp : [bx+si] ... الترتيب لا يهم
            const key = [rmOp.reg, rmOp.reg2].sort().join('+');
            const fixed = key === 'bx+si' || key === 'bx+di' || key === 'bp+si' || key === 'bp+di';
            if (!fixed) unsupported('تركيبة العنوان [' + rmOp.reg + '+' + rmOp.reg2 + '] غير صالحة في 8086');
            rm = PAIR_RM[key];
            if (rmOp.type === 'memory_reg2_disp') { disp = rmOp.disp; hasDisp = true; }
        }

        // اختيار mod: 00 بدون إزاحة، 01 إزاحة 8 بت، 10 إزاحة 16 بت
        // استثناء: [bp] وحده يحتاج إزاحة صفرية لأن mod=00,rm=110 محجوز للعنوان المباشر
        const needsDisp = hasDisp && disp !== 0;
        const bpAlone = (rm === 6 && rmOp.type === 'memory_reg');
        if (!needsDisp && !bpAlone) {
            return [(regField << 3) | rm];
        }
        const d16 = disp & 0xFFFF;
        if (fitsSigned8(d16)) return [0x40 | (regField << 3) | rm, lo(d16)];
        return [0x80 | (regField << 3) | rm, lo(d16), hi(d16)];
    }

    // بادئة تجاوز المقطع إن وُجدت في معامل الذاكرة (مثل es:[bx])
    function segPrefix(op) {
        return (isMem(op) && op.segment) ? [SEG_PREFIX[op.segment]] : [];
    }

    // رقم المسجل (للمسجلات العامة فقط)
    function regNum(o) {
        return o.size === 8 ? REG8[o.reg] : REG16[o.reg];
    }

    // يبني تعليمة بصيغة: [prefix] opcode modrm...
    function withModrm(opcode, regField, rmOp, otherMem) {
        const pre = segPrefix(rmOp).concat(segPrefix(otherMem));
        return pre.concat([opcode], modrm(regField, rmOp));
    }

    // ---------------- ترميز تعليمة واحدة ----------------
    // addrOfIndex: دالة تحوّل رقم التعليمة إلى عنوانها بالبايت (للقفزات)
    // myAddr: عنوان هذه التعليمة، sizeGuess: حجمها المفترض (للقفزات النسبية)
    function encodeCore(instr, myAddr, addrOfIndex, jumpMode) {
        const m = instr.mnemonic;
        const ops = instr.operands;
        const a = ops[0], b = ops[1];

        // --- تعليمات بدون معاملات ---
        if (SIMPLE[m] !== undefined && ops.length === 0) return [SIMPLE[m]];
        if (m === 'ret' && ops.length === 1 && isImm(a)) return [0xC2, lo(a.value), hi(a.value)];

        // --- MOV ---
        if (m === 'mov') return encodeMov(a, b);

        // --- ADD / OR / AND / SUB / XOR / CMP ---
        if (ALU[m]) return encodeAlu(m, a, b);

        // --- TEST ---
        if (m === 'test') {
            if ((isReg(a) || isMem(a)) && isReg(b)) return withModrm(b.size === 8 ? 0x84 : 0x85, regNum(b), a);
            if (isReg(a) && a.reg === 'al' && isImm(b)) return [0xA8, lo(b.value)];
            if (isReg(a) && a.reg === 'ax' && isImm(b)) return [0xA9, lo(b.value), hi(b.value)];
            if ((isReg(a) || isMem(a)) && isImm(b)) {
                return a.size === 8
                    ? withModrm(0xF6, 0, a).concat([lo(b.value)])
                    : withModrm(0xF7, 0, a).concat([lo(b.value), hi(b.value)]);
            }
            unsupported('صيغة TEST غير مدعومة');
        }

        // --- XCHG ---
        if (m === 'xchg') {
            if (isReg16(a) && a.reg === 'ax' && isReg16(b)) return [0x90 + REG16[b.reg]];
            if (isReg16(b) && b.reg === 'ax' && isReg16(a)) return [0x90 + REG16[a.reg]];
            if ((isReg(a) || isMem(a)) && isReg(b)) return withModrm(b.size === 8 ? 0x86 : 0x87, regNum(b), a);
            if (isReg(a) && isMem(b)) return withModrm(a.size === 8 ? 0x86 : 0x87, regNum(a), b);
            unsupported('صيغة XCHG غير مدعومة');
        }

        // --- INC / DEC ---
        if (m === 'inc' || m === 'dec') {
            const n = m === 'inc' ? 0 : 1;
            if (isReg16(a)) return [(m === 'inc' ? 0x40 : 0x48) + REG16[a.reg]];
            if (isReg8(a) || isMem(a)) return withModrm(a.size === 8 ? 0xFE : 0xFF, n, a);
            unsupported('صيغة ' + m.toUpperCase() + ' غير مدعومة');
        }

        // --- NOT / NEG / MUL / DIV ---
        if (GROUP_F6F7[m] !== undefined) {
            if (isReg(a) || isMem(a)) return withModrm(a.size === 8 ? 0xF6 : 0xF7, GROUP_F6F7[m], a);
            unsupported('صيغة ' + m.toUpperCase() + ' غير مدعومة');
        }

        // --- ROL / ROR / SHL / SHR ---
        if (SHIFTS[m] !== undefined) {
            const n = SHIFTS[m];
            const w = a.size === 8 ? 0 : 1;
            if (isImm(b) && b.value === 1) return withModrm(0xD0 + w, n, a);
            if (isReg(b) && b.reg === 'cl') return withModrm(0xD2 + w, n, a);
            // الإزاحة بعدد ثابت أكبر من 1 غير موجودة في 8086 الأصلي (ظهرت مع 80186)
            unsupported(m.toUpperCase() + ' بعدد ثابت غير 1 غير موجودة في 8086 (استخدم CL)');
        }

        // --- PUSH / POP ---
        if (m === 'push') {
            if (isReg16(a)) return [0x50 + REG16[a.reg]];
            if (isSreg(a)) return [0x06 + 8 * SREG[a.reg]];
            if (isMem(a)) return withModrm(0xFF, 6, a);
            unsupported('PUSH بقيمة فورية غير موجود في 8086 الأصلي (ظهر مع 80186)');
        }
        if (m === 'pop') {
            if (isReg16(a)) return [0x58 + REG16[a.reg]];
            if (isSreg(a)) {
                if (a.reg === 'cs') unsupported('POP CS غير صالح');
                return [0x07 + 8 * SREG[a.reg]];
            }
            if (isMem(a)) return withModrm(0x8F, 0, a);
            unsupported('صيغة POP غير مدعومة');
        }

        // --- LEA ---
        if (m === 'lea') {
            if (isReg16(a) && isMem(b)) return withModrm(0x8D, REG16[a.reg], b);
            unsupported('LEA تحتاج مسجل 16 بت وعنوان ذاكرة');
        }

        // --- INT ---
        if (m === 'int' && isImm(a)) return a.value === 3 ? [0xCC] : [0xCD, lo(a.value)];

        // --- IN / OUT ---
        if (m === 'in') {
            const w = (isReg(a) && a.reg === 'ax') ? 1 : 0;
            if (!isReg(a) || (a.reg !== 'al' && a.reg !== 'ax')) unsupported('IN تستخدم AL أو AX فقط');
            if (isImm(b)) {
                if (b.value > 255) unsupported('رقم البورت الفوري يجب أن يكون 0..255 (استخدم DX)');
                return [0xE4 + w, lo(b.value)];
            }
            if (isReg(b) && b.reg === 'dx') return [0xEC + w];
            unsupported('صيغة IN غير مدعومة');
        }
        if (m === 'out') {
            const w = (isReg(b) && b.reg === 'ax') ? 1 : 0;
            if (!isReg(b) || (b.reg !== 'al' && b.reg !== 'ax')) unsupported('OUT تستخدم AL أو AX فقط');
            if (isImm(a)) {
                if (a.value > 255) unsupported('رقم البورت الفوري يجب أن يكون 0..255 (استخدم DX)');
                return [0xE6 + w, lo(a.value)];
            }
            if (isReg(a) && a.reg === 'dx') return [0xEE + w];
            unsupported('صيغة OUT غير مدعومة');
        }

        // --- JMP / CALL / Jcc / LOOP (قفزات نسبية) ---
        if (m === 'jmp' || m === 'call' || JCC[m] !== undefined || LOOPS[m] !== undefined) {
            return encodeBranch(m, a, myAddr, addrOfIndex, jumpMode);
        }

        unsupported('التعليمة ' + m.toUpperCase() + ' لم يُضف لها ترميز بعد');
    }

    // ---- MOV بكل صيغه ----
    function encodeMov(a, b) {
        // مسجل مقطع <- مسجل 16 بت  : 8E /r
        if (isSreg(a) && isReg16(b)) {
            if (a.reg === 'cs') unsupported('MOV CS,... غير صالح');
            return [0x8E, 0xC0 | (SREG[a.reg] << 3) | REG16[b.reg]];
        }
        // مسجل 16 بت <- مسجل مقطع : 8C /r
        if (isReg16(a) && isSreg(b)) return [0x8C, 0xC0 | (SREG[b.reg] << 3) | REG16[a.reg]];
        // مسجل مقطع <- ذاكرة / ذاكرة <- مسجل مقطع
        if (isSreg(a) && isMem(b)) return withModrm(0x8E, SREG[a.reg], b);
        if (isMem(a) && isSreg(b)) return withModrm(0x8C, SREG[b.reg], a);

        // مسجل <- قيمة فورية : B0+r ib  أو  B8+r iw
        if (isReg(a) && isImm(b)) {
            if (isReg8(a)) {
                if (b.value > 0xFF) unsupported('القيمة أكبر من 8 بت');
                return [0xB0 + REG8[a.reg], lo(b.value)];
            }
            if (isReg16(a)) return [0xB8 + REG16[a.reg], lo(b.value), hi(b.value)];
        }
        // ذاكرة <- قيمة فورية : C6 /0 ib  أو  C7 /0 iw
        if (isMem(a) && isImm(b)) {
            return a.size === 8
                ? withModrm(0xC6, 0, a).concat([lo(b.value)])
                : withModrm(0xC7, 0, a).concat([lo(b.value), hi(b.value)]);
        }
        // صيغة المجمّع AL/AX مع عنوان مباشر: A0-A3 (أقصر من ModR/M)
        if (isReg(a) && (a.reg === 'al' || a.reg === 'ax') && b && b.type === 'memory_direct' && !b.segment) {
            return [a.reg === 'al' ? 0xA0 : 0xA1, lo(b.address), hi(b.address)];
        }
        if (isReg(b) && (b.reg === 'al' || b.reg === 'ax') && a && a.type === 'memory_direct' && !a.segment) {
            return [b.reg === 'al' ? 0xA2 : 0xA3, lo(a.address), hi(a.address)];
        }
        // مسجل <- مسجل : نستخدم الصيغة 88/89 (الوجهة في rm) مثل باقي التعليمات.
        // ملاحظة: في 8086 يوجد ترميزان صحيحان لـ MOV reg,reg (89 C3 أو 8B D8)
        // ونحن نختار الأول دائماً ليكون الأسلوب موحداً.
        if (isReg(a) && isReg(b)) {
            if (a.size !== b.size) unsupported('اختلاف حجم المسجلين');
            return withModrm(a.size === 8 ? 0x88 : 0x89, regNum(b), a);
        }
        // مسجل <- ذاكرة : 8A / 8B
        if (isReg(a) && isMem(b)) return withModrm(a.size === 8 ? 0x8A : 0x8B, regNum(a), b);
        // ذاكرة <- مسجل : 88 / 89
        if (isMem(a) && isReg(b)) return withModrm(b.size === 8 ? 0x88 : 0x89, regNum(b), a);

        unsupported('صيغة MOV غير مدعومة');
    }

    // ---- ADD/SUB/AND/OR/XOR/CMP ----
    function encodeAlu(m, a, b) {
        const base = ALU[m][0], n = ALU[m][1];
        // الوجهة r/m والمصدر مسجل : base+0 (8 بت) / base+1 (16 بت)
        if ((isReg(a) || isMem(a)) && isReg(b)) {
            if (isReg(a) && a.size !== b.size) unsupported('اختلاف حجم المسجلين');
            return withModrm(base + (b.size === 8 ? 0 : 1), regNum(b), a);
        }
        // الوجهة مسجل والمصدر ذاكرة : base+2 / base+3
        if (isReg(a) && isMem(b)) return withModrm(base + (a.size === 8 ? 2 : 3), regNum(a), b);

        if ((isReg(a) || isMem(a)) && isImm(b)) {
            if (a.size === 8) {
                if (b.value > 0xFF) unsupported('القيمة أكبر من 8 بت');
                if (isReg(a) && a.reg === 'al') return [base + 4, lo(b.value)];       // صيغة AL المختصرة
                return withModrm(0x80, n, a).concat([lo(b.value)]);
            }
            // 16 بت: إن كانت القيمة تدخل في 8 بت مع إشارة نستخدم 83 /n (أقصر)
            if (fitsSigned8(b.value)) return withModrm(0x83, n, a).concat([lo(b.value)]);
            if (isReg(a) && a.reg === 'ax') return [base + 5, lo(b.value), hi(b.value)]; // صيغة AX المختصرة
            return withModrm(0x81, n, a).concat([lo(b.value), hi(b.value)]);
        }
        unsupported('صيغة ' + m.toUpperCase() + ' غير مدعومة');
    }

    // ---- القفزات والنداء ----
    function encodeBranch(m, a, myAddr, addrOfIndex, jumpMode) {
        // JMP/CALL غير مباشر عبر مسجل أو ذاكرة: FF /4 أو FF /2
        if ((m === 'jmp' || m === 'call') && a && (isReg16(a) || isMem(a))) {
            return withModrm(0xFF, m === 'jmp' ? 4 : 2, a);
        }
        if (!a || a.type !== 'label') unsupported('الهدف يجب أن يكون Label');
        const target = addrOfIndex(a.address);   // عنوان الهدف بالبايت

        // CALL دائماً near: E8 rel16 (الطول 3)
        if (m === 'call') {
            const rel = target - (myAddr + 3);
            return [0xE8, lo(rel), hi(rel)];
        }
        // JMP: short (EB rel8 طول 2) أو near (E9 rel16 طول 3)
        if (m === 'jmp') {
            if (jumpMode === 'short') {
                const rel = target - (myAddr + 2);
                return [0xEB, rel & 0xFF];
            }
            const rel = target - (myAddr + 3);
            return [0xE9, lo(rel), hi(rel)];
        }
        // Jcc و LOOP: rel8 فقط في 8086 (المدى -128..+127)
        const op = JCC[m] !== undefined ? JCC[m] : LOOPS[m];
        const rel = target - (myAddr + 2);
        if (rel < -128 || rel > 127) {
            unsupported('الهدف بعيد (' + rel + ' بايت) والقفز الشرطي في 8086 يصل ±127 فقط');
        }
        return [op, rel & 0xFF];
    }

    // =================================================================
    // generate(program): الدالة الرئيسية
    // تأخذ ناتج Assembler.assemble وترجع مصفوفة نتائج لكل تعليمة:
    //   { index, line, address, bytes:[...], hex:"B8 05 00", error:null | "سبب" }
    // الخطوات:
    //   1) نفترض كل JMP قصير ونحسب العناوين.
    //   2) إن لم يكفِ المدى نحوّل ذلك الـ JMP إلى near ونعيد الحساب (حتى الاستقرار).
    // =================================================================
    function generate(program) {
        const instrs = program.instructions;
        const jmpNear = new Array(instrs.length).fill(false);  // هل هذا الـ JMP صار near؟
        let sizes = new Array(instrs.length).fill(0);
        let addrs = new Array(instrs.length + 1).fill(0);
        let results = [];

        for (let pass = 0; pass < 10; pass++) {
            // حساب العناوين من الأحجام الحالية
            addrs[0] = 0;
            for (let i = 0; i < instrs.length; i++) addrs[i + 1] = addrs[i] + sizes[i];
            const addrOfIndex = idx => addrs[Math.min(idx, instrs.length)];

            let changed = false;
            results = instrs.map((ins, i) => {
                let bytes = null, error = null;
                try {
                    bytes = encodeCore(ins, addrs[i], addrOfIndex, jmpNear[i] ? 'near' : 'short');
                } catch (e) {
                    if (!e.isUnsupported) throw e;
                    // JMP قصير خارج المدى؟ لا يحدث: JMP لا يرمي، فقط Jcc/LOOP
                    error = e.message;
                }
                // JMP short خارج المدى → نكبّره إلى near
                if (bytes && ins.mnemonic === 'jmp' && !jmpNear[i] && bytes[0] === 0xEB) {
                    const target = addrOfIndex(ins.operands[0].address);
                    const rel = target - (addrs[i] + 2);
                    if (rel < -128 || rel > 127) { jmpNear[i] = true; changed = true; }
                }
                const newSize = bytes ? bytes.length : 0;
                if (newSize !== sizes[i]) { sizes[i] = newSize; changed = true; }
                return { index: ins.index, line: ins.sourceLine, address: addrs[i], bytes, error };
            });
            if (!changed) break;
        }

        // تحويل البايتات إلى نص Hex للعرض
        return results.map(r => ({
            ...r,
            hex: r.bytes ? r.bytes.map(b => b.toString(16).toUpperCase().padStart(2, '0')).join(' ') : ''
        }));
    }

    return { generate };
})();

// يسمح لاختبارات Node بتحميل الملف بدون المتصفح
if (typeof module !== 'undefined' && module.exports) module.exports = MachineCode;
