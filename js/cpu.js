"use strict";

// ملف المعالج (CPU): يحاكي معالج 8086. يحتفظ بالمسجلات والـ Flags والذاكرة والبورتات،
// ويحتوي الدالة step() التي تنفّذ تعليمة واحدة في كل مرة (قلب المحاكي).

const CPU = (() => {
    // حالة المعالج الداخلية (متغيرات خاصة بالملف):
    // regs: المسجلات 16 بت (ax,bx,cx,dx,sp,bp,si,di,ip,ds,ss,cs,es)
    let regs = {};
    // flags: حالة الأعلام cf,zf,sf,of,pf,af (كل واحد 0 أو 1)
    let flags = {};
    // memory: مصفوفة بايتات تمثل الذاكرة (64KB)
    let memory = null;
    // ioPorts: قيم بورتات الإدخال/الإخراج
    let ioPorts = {};
    // program: ناتج الـ Assembler المحمّل (قائمة التعليمات)
    let program = null;
    // halted: هل توقف البرنامج؟ ، maxSteps: حد أقصى للخطوات ، stepCount: عدد الخطوات المنفذة
    let halted = false;
    let maxSteps = 100000;
    let stepCount = 0;
    // دوال ربط (Callbacks) تضعها الواجهة ليعرف المعالج كيف يتصل بـ LED والطرفية والمؤقت
    let onPortWrite = null;
    let onPortRead = null;
    let onHalt = null;
    let onConsoleWrite = null;
    let onConsoleRead = null;
    let onConsoleReady = null;
    let audioCtx = null;
    // directionFlag: اتجاه عمليات النصوص (0 للأمام CLD ، 1 للخلف STD)
    let directionFlag = 0;

    // تصفير المعالج: المسجلات والـ Flags والذاكرة والبورتات وعدّاد الخطوات
    function init() {
        regs = {
            ax: 0, bx: 0, cx: 0, dx: 0,
            sp: 0x0100, bp: 0, si: 0, di: 0,
            ip: 0,
            ds: 0x1000, ss: 0x2000, cs: 0x0000, es: 0x0000
        };
        flags = { cf: 0, zf: 0, sf: 0, of: 0, pf: 0, af: 0 };
        memory = new Uint8Array(65536);
        ioPorts = {};
        halted = false;
        stepCount = 0;
        directionFlag = 0;
    }

    // تحميل ناتج الـ Assembler: IP=0 وتحديد مقطع DS ونسخ بيانات DB/DW إلى الذاكرة
    function loadProgram(assembled) {
        program = assembled;
        regs.ip = 0;
        regs.ds = assembled.dataSegAddr & 0xFFFF;
        halted = false;
        stepCount = 0;

        for (let addr in assembled.dataBytes) {
            let physAddr = (regs.ds + parseInt(addr)) & 0xFFFF;
            memory[physAddr] = assembled.dataBytes[addr];
        }
    }

    // إعادة المعالج لحالته الأولى (init) مع إلغاء البرنامج المحمّل
    function reset() {
        init();
        program = null;
    }

    // 8-bit register accessors
    // قراءة مسجل 8 بت (AL/AH/...) من المسجل 16 بت الذي يحويه
    function getReg8(name) {
        switch (name) {
            case 'al': return regs.ax & 0xFF;
            case 'ah': return (regs.ax >> 8) & 0xFF;
            case 'bl': return regs.bx & 0xFF;
            case 'bh': return (regs.bx >> 8) & 0xFF;
            case 'cl': return regs.cx & 0xFF;
            case 'ch': return (regs.cx >> 8) & 0xFF;
            case 'dl': return regs.dx & 0xFF;
            case 'dh': return (regs.dx >> 8) & 0xFF;
            default: return 0;
        }
    }

    // كتابة مسجل 8 بت دون تغيير النصف الآخر من المسجل 16 بت
    function setReg8(name, val) {
        val = val & 0xFF;
        switch (name) {
            case 'al': regs.ax = (regs.ax & 0xFF00) | val; break;
            case 'ah': regs.ax = (regs.ax & 0x00FF) | (val << 8); break;
            case 'bl': regs.bx = (regs.bx & 0xFF00) | val; break;
            case 'bh': regs.bx = (regs.bx & 0x00FF) | (val << 8); break;
            case 'cl': regs.cx = (regs.cx & 0xFF00) | val; break;
            case 'ch': regs.cx = (regs.cx & 0x00FF) | (val << 8); break;
            case 'dl': regs.dx = (regs.dx & 0xFF00) | val; break;
            case 'dh': regs.dx = (regs.dx & 0x00FF) | (val << 8); break;
        }
    }

    // قراءة مسجل 16 بت
    function getReg16(name) {
        switch (name) {
            case 'ax': return regs.ax;
            case 'bx': return regs.bx;
            case 'cx': return regs.cx;
            case 'dx': return regs.dx;
            case 'sp': return regs.sp;
            case 'bp': return regs.bp;
            case 'si': return regs.si;
            case 'di': return regs.di;
            case 'ip': return regs.ip;
            case 'ds': return regs.ds;
            case 'ss': return regs.ss;
            case 'cs': return regs.cs;
            case 'es': return regs.es;
            default: return 0;
        }
    }

    // كتابة مسجل 16 بت (مع قص القيمة إلى 16 بت)
    function setReg16(name, val) {
        val = val & 0xFFFF;
        switch (name) {
            case 'ax': regs.ax = val; break;
            case 'bx': regs.bx = val; break;
            case 'cx': regs.cx = val; break;
            case 'dx': regs.dx = val; break;
            case 'sp': regs.sp = val; break;
            case 'bp': regs.bp = val; break;
            case 'si': regs.si = val; break;
            case 'di': regs.di = val; break;
            case 'ip': regs.ip = val; break;
            case 'ds': regs.ds = val; break;
            case 'ss': regs.ss = val; break;
            case 'cs': regs.cs = val; break;
            case 'es': regs.es = val; break;
        }
    }

    // قراءة أي مسجل (8 أو 16 بت) بالاسم
    function getRegValue(op) {
        if (op.size === 8) return getReg8(op.reg);
        return getReg16(op.reg);
    }

    // كتابة أي مسجل (8 أو 16 بت) بالاسم
    function setRegValue(op, val) {
        if (op.size === 8) setReg8(op.reg, val);
        else setReg16(op.reg, val);
    }

    const REGS8 = ['al','ah','bl','bh','cl','ch','dl','dh'];

    // قيمة المسجل المستخدم كعنوان داخل الأقواس مثل [bx]
    function registerOffset(name) {
        if (!name) return 0;
        name = name.toLowerCase();
        if (REGS8.includes(name)) return getReg8(name);
        return getReg16(name);
    }

    // تحديد مقطع الذاكرة: SS إذا استُخدم BP/SP، وإلا DS (أو المقطع المكتوب صراحةً)
    function getSegBase(op) {
        if (op.segment) return getReg16(op.segment);
        if (op.reg === 'bp' || op.reg === 'sp' || op.reg2 === 'bp' || op.reg2 === 'sp') return regs.ss;
        return regs.ds;
    }

    // Pixel framebuffer is memory-mapped at physical E000h-E3FFh. Offsets in
    // that range target the display even when DS is the data segment (1000h).
    const PIXEL_VRAM = 0xE000;
    const PIXEL_VRAM_END = 0xE400;

    // حساب العنوان الفيزيائي = مقطع + إزاحة (مع استثناء ذاكرة شاشة البكسل E000h)
    function physAddr(seg, offset) {
        offset = offset & 0xFFFF;
        if (offset >= PIXEL_VRAM && offset < PIXEL_VRAM_END) return offset;
        return ((seg || 0) + offset) & 0xFFFF;
    }

    // حساب الإزاحة (Offset) من نوع المعامل: مباشر أو مسجل أو مسجل+إزاحة ...
    function memoryOffset(op) {
        if (op.type === 'memory_direct') return (op.address || 0) & 0xFFFF;
        if (op.type === 'memory_reg') return registerOffset(op.reg) & 0xFFFF;
        if (op.type === 'memory_reg_disp') {
            return (registerOffset(op.reg) + (op.disp || 0)) & 0xFFFF;
        }
        if (op.type === 'memory_reg2') {
            return (registerOffset(op.reg) + registerOffset(op.reg2)) & 0xFFFF;
        }
        if (op.type === 'memory_reg2_disp') {
            return (registerOffset(op.reg) + registerOffset(op.reg2) + (op.disp || 0)) & 0xFFFF;
        }
        return 0;
    }

    // العنوان الفعلي النهائي لمعامل ذاكرة
    function effectiveAddress(op) {
        return physAddr(getSegBase(op), memoryOffset(op));
    }

    // قراءة قيمة من الذاكرة (بايت واحد أو كلمة 16 بت Little-Endian)
    function readMem(op) {
        let addr = effectiveAddress(op);
        if (op.size === 16) {
            let lo = memory[addr] || 0;
            let hi = memory[(addr + 1) & 0xFFFF] || 0;
            return (lo | (hi << 8)) & 0xFFFF;
        }
        return memory[addr] || 0;
    }

    // كتابة قيمة في الذاكرة (بايت أو كلمة)
    function writeMem(op, val) {
        let addr = effectiveAddress(op);
        if (op.size === 16) {
            memory[addr] = val & 0xFF;
            memory[(addr + 1) & 0xFFFF] = (val >> 8) & 0xFF;
        } else {
            memory[addr] = val & 0xFF;
        }
    }

    // قراءة قيمة أي معامل: مسجل أو قيمة فورية أو ذاكرة
    function getValue(op) {
        if (!op) return 0;
        switch (op.type) {
            case 'register': return getRegValue(op);
            case 'immediate': return op.value;
            case 'memory_direct':
            case 'memory_reg':
            case 'memory_reg_disp':
            case 'memory_reg2':
            case 'memory_reg2_disp':
                return readMem(op);
            case 'label': return op.address;
            default: return 0;
        }
    }

    // كتابة قيمة في معامل الوجهة: مسجل أو ذاكرة
    function setValue(op, val) {
        if (!op) return;
        switch (op.type) {
            case 'register': setRegValue(op, val); break;
            case 'memory_direct':
            case 'memory_reg':
            case 'memory_reg_disp':
            case 'memory_reg2':
            case 'memory_reg2_disp':
                writeMem(op, val); break;
        }
    }

    // حجم العملية بالبت (8 أو 16) من المعاملات
    function getOperandSize(op) {
        if (!op) return 8;
        if (op.size) return op.size;
        if (op.type === 'register') return op.size;
        return 8;
    }

    // حساب Parity Flag: 1 إذا كان عدد البتات 1 في أقل 8 بت زوجياً
    function parity(val) {
        val = val & 0xFF;
        let bits = 0;
        while (val) { bits += val & 1; val >>= 1; }
        return (bits % 2 === 0) ? 1 : 0;
    }

    // تحديث الـ Flags بعد جمع/طرح 8 بت (ZF, SF, PF, CF, OF, AF)
    function updateFlags8(result, op1, op2, isSub) {
        let r = result & 0xFF;
        flags.zf = (r === 0) ? 1 : 0;
        flags.sf = (r & 0x80) ? 1 : 0;
        flags.pf = parity(r);

        if (isSub) {
            flags.cf = (result < 0 || result > 0xFF) ? 1 : 0;
            let s1 = (op1 & 0x80) ? op1 - 256 : op1;
            let s2 = (op2 & 0x80) ? op2 - 256 : op2;
            let sr = s1 - s2;
            flags.of = (sr < -128 || sr > 127) ? 1 : 0;
            flags.af = ((op1 & 0x0F) < (op2 & 0x0F)) ? 1 : 0;
        } else {
            flags.cf = (result > 0xFF) ? 1 : 0;
            let s1 = (op1 & 0x80) ? op1 - 256 : op1;
            let s2 = (op2 & 0x80) ? op2 - 256 : op2;
            let sr = s1 + s2;
            flags.of = (sr < -128 || sr > 127) ? 1 : 0;
            flags.af = ((op1 & 0x0F) + (op2 & 0x0F) > 0x0F) ? 1 : 0;
        }
    }

    // تحديث الـ Flags بعد جمع/طرح 16 بت
    function updateFlags16(result, op1, op2, isSub) {
        let r = result & 0xFFFF;
        flags.zf = (r === 0) ? 1 : 0;
        flags.sf = (r & 0x8000) ? 1 : 0;
        flags.pf = parity(r & 0xFF);

        if (isSub) {
            flags.cf = (result < 0 || result > 0xFFFF) ? 1 : 0;
            let s1 = (op1 & 0x8000) ? op1 - 65536 : op1;
            let s2 = (op2 & 0x8000) ? op2 - 65536 : op2;
            let sr = s1 - s2;
            flags.of = (sr < -32768 || sr > 32767) ? 1 : 0;
        } else {
            flags.cf = (result > 0xFFFF) ? 1 : 0;
            let s1 = (op1 & 0x8000) ? op1 - 65536 : op1;
            let s2 = (op2 & 0x8000) ? op2 - 65536 : op2;
            let sr = s1 + s2;
            flags.of = (sr < -32768 || sr > 32767) ? 1 : 0;
        }
        flags.af = ((op1 & 0x0F) + (op2 & 0x0F) > 0x0F) ? 1 : 0;
    }

    // تحديث الـ Flags بعد عملية منطقية 8 بت (AND/OR/XOR): CF و OF تصبح 0
    function updateFlagsResult8(val) {
        val = val & 0xFF;
        flags.zf = (val === 0) ? 1 : 0;
        flags.sf = (val & 0x80) ? 1 : 0;
        flags.pf = parity(val);
        flags.cf = 0;
        flags.of = 0;
    }

    // تحديث الـ Flags بعد عملية منطقية 16 بت
    function updateFlagsResult16(val) {
        val = val & 0xFFFF;
        flags.zf = (val === 0) ? 1 : 0;
        flags.sf = (val & 0x8000) ? 1 : 0;
        flags.pf = parity(val & 0xFF);
        flags.cf = 0;
        flags.of = 0;
    }

    // PUSH: إنقاص SP بمقدار 2 ثم كتابة القيمة في قمة المكدس
    function pushStack(val) {
        regs.sp = (regs.sp - 2) & 0xFFFF;
        let addr = (regs.ss + regs.sp) & 0xFFFF;
        memory[addr] = val & 0xFF;
        memory[(addr + 1) & 0xFFFF] = (val >> 8) & 0xFF;
    }

    // POP: قراءة القيمة من قمة المكدس ثم زيادة SP بمقدار 2
    function popStack() {
        let addr = (regs.ss + regs.sp) & 0xFFFF;
        let val = memory[addr] | (memory[(addr + 1) & 0xFFFF] << 8);
        regs.sp = (regs.sp + 2) & 0xFFFF;
        return val;
    }

    // كتابة بايت في بورت إخراج (OUT) وإبلاغ الواجهة (LED/7-Seg/الطرفية ...)
    function portWrite(port, val) {
        ioPorts[port] = val & 0xFF;
        if (onPortWrite) onPortWrite(port, val & 0xFF);
        if (port === 0x61) {
            playSpeaker(val);
        }
    }

    // قراءة بايت من بورت إدخال (IN)
    function portRead(port) {
        if (onPortRead) {
            const val = onPortRead(port);
            if (val !== null && val !== undefined) return val & 0xFF;
        }
        if (ioPorts[port] !== undefined) return ioPorts[port];
        return 0;
    }

    // تشغيل صوت صفير قصير (PC Speaker على البورت 61h)
    function playSpeaker(val) {
        try {
            if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            if (val & 0x01) {
                let osc = audioCtx.createOscillator();
                let gain = audioCtx.createGain();
                osc.type = 'square';
                osc.frequency.value = 800;
                gain.gain.value = 0.1;
                osc.connect(gain);
                gain.connect(audioCtx.destination);
                osc.start();
                osc.stop(audioCtx.currentTime + 0.05);
            }
        } catch (e) { /* audio not available */ }
    }

    // تنفيذ عملية نصوص واحدة: MOVSB / LODSB / STOSB / CMPSB / SCASB
    function execStringOp(mnemonic) {
        let delta = directionFlag ? -1 : 1;
        switch (mnemonic) {
            case 'movsb': {
                let srcAddr = physAddr(regs.ds, regs.si);
                let dstAddr = physAddr(regs.es, regs.di);
                memory[dstAddr] = memory[srcAddr];
                regs.si = (regs.si + delta) & 0xFFFF;
                regs.di = (regs.di + delta) & 0xFFFF;
                break;
            }
            case 'lodsb': {
                let srcAddr = physAddr(regs.ds, regs.si);
                setReg8('al', memory[srcAddr]);
                regs.si = (regs.si + delta) & 0xFFFF;
                break;
            }
            case 'stosb': {
                let dstAddr = physAddr(regs.es, regs.di);
                memory[dstAddr] = getReg8('al');
                regs.di = (regs.di + delta) & 0xFFFF;
                break;
            }
            case 'cmpsb': {
                let a = memory[physAddr(regs.ds, regs.si)];
                let b = memory[physAddr(regs.es, regs.di)];
                updateFlags8(a - b, a, b, true);
                regs.si = (regs.si + delta) & 0xFFFF;
                regs.di = (regs.di + delta) & 0xFFFF;
                break;
            }
            case 'scasb': {
                let al = getReg8('al');
                let b = memory[physAddr(regs.es, regs.di)];
                updateFlags8(al - b, al, b, true);
                regs.di = (regs.di + delta) & 0xFFFF;
                break;
            }
        }
    }

    // تنفيذ تعليمة واحدة عند IP الحالي. تعيد {halted, line, mnemonic}. كل case أدناه = تعليمة
    function step() {
        if (halted || !program) return { halted: true };
        if (regs.ip >= program.instructions.length) {
            halted = true;
            if (onHalt) onHalt('Program ended (no more instructions)');
            return { halted: true };
        }
        if (stepCount >= maxSteps) {
            halted = true;
            if (onHalt) onHalt('Execution limit reached (' + maxSteps + ' steps)');
            return { halted: true };
        }

        stepCount++;
        let instr = program.instructions[regs.ip];
        let op = instr.operands;
        let jumped = false;

        switch (instr.mnemonic) {
            // NOP: لا شيء
            case 'nop':
                break;

            // HLT: إيقاف المعالج
            case 'hlt':
                halted = true;
                if (onHalt) onHalt('HLT instruction');
                return { halted: true, line: instr.sourceLine };

            // MOV: نسخ المصدر إلى الوجهة
            case 'mov': {
                let val = getValue(op[1]);
                let destSize = getOperandSize(op[0]);
                if (destSize === 16 && op[1] && op[1].size === 8 && op[1].type === 'immediate') {
                    // zero-extend 8-bit immediate to 16-bit for 16-bit dest
                }
                setValue(op[0], val);
                break;
            }

            // ADD: جمع
            case 'add': {
                let a = getValue(op[0]);
                let b = getValue(op[1]);
                let size = getOperandSize(op[0]);
                let result = a + b;
                if (size === 8) {
                    updateFlags8(result, a, b, false);
                    setValue(op[0], result & 0xFF);
                } else {
                    updateFlags16(result, a, b, false);
                    setValue(op[0], result & 0xFFFF);
                }
                break;
            }

            // SUB: طرح
            case 'sub': {
                let a = getValue(op[0]);
                let b = getValue(op[1]);
                let size = getOperandSize(op[0]);
                let result = a - b;
                if (size === 8) {
                    updateFlags8(result, a, b, true);
                    setValue(op[0], result & 0xFF);
                } else {
                    updateFlags16(result, a, b, true);
                    setValue(op[0], result & 0xFFFF);
                }
                break;
            }

            // INC: زيادة 1
            case 'inc': {
                let a = getValue(op[0]);
                let size = getOperandSize(op[0]);
                let oldCf = flags.cf;
                let result = a + 1;
                if (size === 8) {
                    updateFlags8(result, a, 1, false);
                    setValue(op[0], result & 0xFF);
                } else {
                    updateFlags16(result, a, 1, false);
                    setValue(op[0], result & 0xFFFF);
                }
                flags.cf = oldCf; // INC doesn't affect CF
                break;
            }

            // DEC: إنقاص 1
            case 'dec': {
                let a = getValue(op[0]);
                let size = getOperandSize(op[0]);
                let oldCf = flags.cf;
                let result = a - 1;
                if (size === 8) {
                    updateFlags8(result, a, 1, true);
                    setValue(op[0], result & 0xFF);
                } else {
                    updateFlags16(result, a, 1, true);
                    setValue(op[0], result & 0xFFFF);
                }
                flags.cf = oldCf; // DEC doesn't affect CF
                break;
            }

            // CMP: مقارنة بالطرح بدون حفظ النتيجة (Flags فقط)
            case 'cmp': {
                let a = getValue(op[0]);
                let b = getValue(op[1]);
                let size = getOperandSize(op[0]);
                let result = a - b;
                if (size === 8) {
                    updateFlags8(result, a, b, true);
                } else {
                    updateFlags16(result, a, b, true);
                }
                break;
            }

            // AND: و منطقية
            case 'and': {
                let a = getValue(op[0]);
                let b = getValue(op[1]);
                let result = a & b;
                let size = getOperandSize(op[0]);
                if (size === 8) updateFlagsResult8(result);
                else updateFlagsResult16(result);
                setValue(op[0], result);
                break;
            }

            // OR: أو منطقية
            case 'or': {
                let a = getValue(op[0]);
                let b = getValue(op[1]);
                let result = a | b;
                let size = getOperandSize(op[0]);
                if (size === 8) updateFlagsResult8(result);
                else updateFlagsResult16(result);
                setValue(op[0], result);
                break;
            }

            // XOR: أو حصرية
            case 'xor': {
                let a = getValue(op[0]);
                let b = getValue(op[1]);
                let result = a ^ b;
                let size = getOperandSize(op[0]);
                if (size === 8) updateFlagsResult8(result);
                else updateFlagsResult16(result);
                setValue(op[0], result);
                break;
            }

            // NOT: عكس كل البتات
            case 'not': {
                let a = getValue(op[0]);
                let size = getOperandSize(op[0]);
                let result = (size === 8) ? (~a) & 0xFF : (~a) & 0xFFFF;
                setValue(op[0], result);
                break;
            }

            // NEG: عكس الإشارة
            case 'neg': {
                let a = getValue(op[0]);
                let size = getOperandSize(op[0]);
                let result;
                if (size === 8) {
                    result = (-a) & 0xFF;
                    updateFlags8(256 - a, 0, a, true);
                } else {
                    result = (-a) & 0xFFFF;
                    updateFlags16(65536 - a, 0, a, true);
                }
                flags.cf = (a !== 0) ? 1 : 0;
                setValue(op[0], result);
                break;
            }

            // TEST: AND للفحص بدون حفظ النتيجة
            case 'test': {
                let a = getValue(op[0]);
                let b = getValue(op[1]);
                let result = a & b;
                let size = getOperandSize(op[0]);
                if (size === 8) updateFlagsResult8(result);
                else updateFlagsResult16(result);
                break;
            }

            // ROL: تدوير لليسار
            case 'rol': {
                let val = getValue(op[0]);
                let cnt = op[1] ? getValue(op[1]) : 1;
                let size = getOperandSize(op[0]);
                for (let i = 0; i < cnt; i++) {
                    if (size === 8) {
                        let msb = (val >> 7) & 1;
                        val = ((val << 1) | msb) & 0xFF;
                        flags.cf = msb;
                    } else {
                        let msb = (val >> 15) & 1;
                        val = ((val << 1) | msb) & 0xFFFF;
                        flags.cf = msb;
                    }
                }
                setValue(op[0], val);
                break;
            }

            // ROR: تدوير لليمين
            case 'ror': {
                let val = getValue(op[0]);
                let cnt = op[1] ? getValue(op[1]) : 1;
                let size = getOperandSize(op[0]);
                for (let i = 0; i < cnt; i++) {
                    let lsb = val & 1;
                    if (size === 8) {
                        val = ((val >> 1) | (lsb << 7)) & 0xFF;
                    } else {
                        val = ((val >> 1) | (lsb << 15)) & 0xFFFF;
                    }
                    flags.cf = lsb;
                }
                setValue(op[0], val);
                break;
            }

            // SHL: إزاحة لليسار (ضرب ×2)
            case 'shl': {
                let val = getValue(op[0]);
                let cnt = op[1] ? getValue(op[1]) : 1;
                let size = getOperandSize(op[0]);
                for (let i = 0; i < cnt; i++) {
                    flags.cf = (size === 8) ? ((val >> 7) & 1) : ((val >> 15) & 1);
                    val = (size === 8) ? (val << 1) & 0xFF : (val << 1) & 0xFFFF;
                }
                if (size === 8) updateFlagsResult8(val);
                else updateFlagsResult16(val);
                setValue(op[0], val);
                break;
            }

            // SHR: إزاحة لليمين (قسمة ÷2)
            case 'shr': {
                let val = getValue(op[0]);
                let cnt = op[1] ? getValue(op[1]) : 1;
                for (let i = 0; i < cnt; i++) {
                    flags.cf = val & 1;
                    val = val >> 1;
                }
                let size = getOperandSize(op[0]);
                if (size === 8) updateFlagsResult8(val);
                else updateFlagsResult16(val);
                setValue(op[0], val);
                break;
            }

            // JMP: قفز غير مشروط
            case 'jmp': {
                let target = op[0];
                if (target.type === 'label') {
                    regs.ip = target.address;
                } else {
                    regs.ip = getValue(target);
                }
                jumped = true;
                break;
            }

            // JZ/JE: قفز إذا ZF=1 (متساويان)
            case 'jz': case 'je': {
                if (flags.zf === 1) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }

            // JNZ/JNE: قفز إذا ZF=0
            case 'jnz': case 'jne': {
                if (flags.zf === 0) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }

            // JC/JB: قفز إذا CF=1
            case 'jc': case 'jb': {
                if (flags.cf === 1) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }

            // JNC/JAE: قفز إذا CF=0
            case 'jnc': case 'jae': {
                if (flags.cf === 0) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }

            // JS: قفز إذا SF=1 (سالب)
            case 'js': {
                if (flags.sf === 1) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }

            // JNS: قفز إذا SF=0
            case 'jns': {
                if (flags.sf === 0) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }

            // JO: قفز إذا OF=1
            case 'jo': {
                if (flags.of === 1) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }

            // JNO: قفز إذا OF=0
            case 'jno': {
                if (flags.of === 0) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }

            // JG: قفز إذا أكبر (بإشارة)
            case 'jg': case 'jnle': {
                if (flags.zf === 0 && flags.sf === flags.of) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }

            // JGE: أكبر أو يساوي (بإشارة)
            case 'jge': case 'jnl': {
                if (flags.sf === flags.of) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }

            // JL: قفز إذا أصغر (بإشارة)
            case 'jl': case 'jnge': {
                if (flags.sf !== flags.of) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }

            // JLE: أصغر أو يساوي (بإشارة)
            case 'jle': case 'jng': {
                if (flags.zf === 1 || flags.sf !== flags.of) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }

            // JA: أكبر (بدون إشارة)
            case 'ja': case 'jnbe': {
                if (flags.cf === 0 && flags.zf === 0) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }

            // JBE: أصغر أو يساوي (بدون إشارة)
            case 'jbe': case 'jna': {
                if (flags.cf === 1 || flags.zf === 1) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }

            // CALL: استدعاء إجراء (حفظ عنوان العودة في المكدس)
            case 'call': {
                let target = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                pushStack(regs.ip + 1);
                regs.ip = target;
                jumped = true;
                break;
            }

            // RET: العودة من الإجراء
            case 'ret': {
                regs.ip = popStack();
                jumped = true;
                break;
            }

            // INT: مقاطعة برمجية (INT 21h خدمات DOS)
            case 'int': {
                let intNum = getValue(op[0]);
                if (intNum === 0x21) {
                    let ah = getReg8('ah');
                    if (ah === 0x4C) {
                        halted = true;
                        if (onHalt) onHalt('Program terminated (INT 21h, AH=4Ch)');
                        return { halted: true, line: instr.sourceLine };
                    }
                    if (ah === 0x02) {
                        dosWriteChar(getReg8('dl'));
                    } else if (ah === 0x09) {
                        dosWriteString();
                    } else if (ah === 0x01) {
                        if (onConsoleReady && !onConsoleReady()) {
                            stepCount--;
                            jumped = true;
                            break;
                        }
                        let ch = onConsoleRead ? (onConsoleRead() & 0xFF) : 0;
                        setReg8('al', ch);
                        dosEchoInput(ch);
                    }
                }
                break;
            }

            // IRET: العودة من مقاطعة
            case 'iret': {
                regs.ip = popStack();
                let flagsWord = popStack();
                flags.cf = flagsWord & 1;
                flags.pf = (flagsWord >> 2) & 1;
                flags.af = (flagsWord >> 4) & 1;
                flags.zf = (flagsWord >> 6) & 1;
                flags.sf = (flagsWord >> 7) & 1;
                flags.of = (flagsWord >> 11) & 1;
                jumped = true;
                break;
            }

            // PUSH: وضع قيمة في المكدس
            case 'push': {
                let val = getValue(op[0]);
                if (getOperandSize(op[0]) === 8) val = val & 0xFF;
                pushStack(val);
                break;
            }

            // POP: سحب قيمة من المكدس
            case 'pop': {
                let val = popStack();
                setValue(op[0], val);
                break;
            }

            // IN: قراءة من بورت
            case 'in': {
                let port;
                if (op[1].type === 'register') {
                    port = getValue(op[1]);
                } else {
                    port = getValue(op[1]);
                }
                let val = portRead(port);
                setValue(op[0], val);
                break;
            }

            // OUT: كتابة إلى بورت
            case 'out': {
                let port;
                if (op[0].type === 'register') {
                    port = getValue(op[0]);
                } else {
                    port = getValue(op[0]);
                }
                let val = getValue(op[1]);
                portWrite(port, val);
                break;
            }

            // XCHG: تبديل قيمتين
            case 'xchg': {
                let a = getValue(op[0]);
                let b = getValue(op[1]);
                setValue(op[0], b);
                setValue(op[1], a);
                break;
            }

            // MUL: ضرب بدون إشارة
            case 'mul': {
                let val = getValue(op[0]);
                let al = getReg8('al');
                let result = al * val;
                regs.ax = result & 0xFFFF;
                flags.cf = flags.of = (result > 0xFF) ? 1 : 0;
                break;
            }

            // DIV: قسمة بدون إشارة
            case 'div': {
                let val = getValue(op[0]);
                if (val === 0) {
                    halted = true;
                    if (onHalt) onHalt('Division by zero!');
                    return { halted: true, line: instr.sourceLine };
                }
                let ax = regs.ax;
                let quotient = Math.floor(ax / val) & 0xFF;
                let remainder = (ax % val) & 0xFF;
                setReg8('al', quotient);
                setReg8('ah', remainder);
                break;
            }

            // CBW: تمديد إشارة AL إلى AX
            case 'cbw': {
                let al = getReg8('al');
                regs.ax = (al & 0x80) ? (0xFF00 | al) : al;
                break;
            }

            // CWD: تمديد إشارة AX إلى DX:AX
            case 'cwd': {
                regs.dx = (regs.ax & 0x8000) ? 0xFFFF : 0;
                break;
            }

            // LEA: تحميل العنوان (وليس القيمة)
            case 'lea': {
                if (op[1]) {
                    let addr = op[1].address || 0;
                    if (op[1].type === 'memory_reg') addr = getReg16(op[1].reg);
                    if (op[1].type === 'memory_reg_disp') addr = getReg16(op[1].reg) + (op[1].disp || 0);
                    setValue(op[0], addr & 0xFFFF);
                }
                break;
            }

            // STC: CF=1
            case 'stc': flags.cf = 1; break;
            // CLC: CF=0
            case 'clc': flags.cf = 0; break;
            // CMC: عكس CF
            case 'cmc': flags.cf = flags.cf ? 0 : 1; break;
            // STD: اتجاه النصوص للخلف
            case 'std': directionFlag = 1; break;
            // CLD: اتجاه النصوص للأمام
            case 'cld': directionFlag = 0; break;
            // CLI: منع المقاطعات
            case 'cli': break;
            // STI: السماح بالمقاطعات
            case 'sti': break;

            // LOOP: إنقاص CX والقفز إذا لم يصل لصفر
            case 'loop': {
                regs.cx = (regs.cx - 1) & 0xFFFF;
                if (regs.cx !== 0) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }

            // LOOPE: كـ LOOP بشرط ZF=1
            case 'loope': case 'loopz': {
                regs.cx = (regs.cx - 1) & 0xFFFF;
                if (regs.cx !== 0 && flags.zf === 1) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }

            // LOOPNE: كـ LOOP بشرط ZF=0
            case 'loopne': case 'loopnz': {
                regs.cx = (regs.cx - 1) & 0xFFFF;
                if (regs.cx !== 0 && flags.zf === 0) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }

            // MOVSB: نسخ بايت من DS:SI إلى ES:DI
            case 'movsb':
                execStringOp('movsb');
                break;
            // LODSB: تحميل بايت من DS:SI إلى AL
            case 'lodsb':
                execStringOp('lodsb');
                break;
            // STOSB: تخزين AL في ES:DI
            case 'stosb':
                execStringOp('stosb');
                break;
            // CMPSB: مقارنة بايتين
            case 'cmpsb':
                execStringOp('cmpsb');
                break;
            // SCASB: مقارنة AL مع ES:DI
            case 'scasb':
                execStringOp('scasb');
                break;

            // REP: تكرار العملية النصية CX مرة
            case 'rep': case 'repe': case 'repz': case 'repne': case 'repnz': {
                let nextIp = regs.ip + 1;
                if (nextIp < program.instructions.length) {
                    let nextInstr = program.instructions[nextIp];
                    let stringOps = ['movsb', 'stosb', 'lodsb', 'cmpsb', 'scasb'];
                    let isRepNe = (instr.mnemonic === 'repne' || instr.mnemonic === 'repnz');
                    if (stringOps.includes(nextInstr.mnemonic)) {
                        while (regs.cx > 0) {
                            regs.cx = (regs.cx - 1) & 0xFFFF;
                            execStringOp(nextInstr.mnemonic);
                            if (nextInstr.mnemonic === 'cmpsb' || nextInstr.mnemonic === 'scasb') {
                                // Keep remaining CX; do not zero it on early exit (8086 REPE/REPNE)
                                if (isRepNe ? flags.zf === 1 : flags.zf === 0) break;
                            }
                        }
                        // Skip the string instruction; REP already executed it
                        regs.ip = nextIp + 1;
                    } else {
                        regs.ip = nextIp;
                    }
                    jumped = true;
                }
                break;
            }

            // XLATB: AL = جدول[BX+AL]
            case 'xlatb': {
                let addr = (regs.ds + regs.bx + getReg8('al')) & 0xFFFF;
                setReg8('al', memory[addr]);
                break;
            }

            // LAHF: تحميل الـ Flags في AH
            case 'lahf': {
                let val = 0;
                val |= flags.cf;
                val |= (1 << 1);
                val |= (flags.pf << 2);
                val |= (flags.af << 4);
                val |= (flags.zf << 6);
                val |= (flags.sf << 7);
                setReg8('ah', val);
                break;
            }

            // SAHF: تخزين AH في الـ Flags
            case 'sahf': {
                let val = getReg8('ah');
                flags.cf = val & 1;
                flags.pf = (val >> 2) & 1;
                flags.af = (val >> 4) & 1;
                flags.zf = (val >> 6) & 1;
                flags.sf = (val >> 7) & 1;
                break;
            }

            // JNLE: نفس JG
            case 'jnle': {
                if (flags.zf === 0 && flags.sf === flags.of) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }
            // JNL: نفس JGE
            case 'jnl': {
                if (flags.sf === flags.of) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }
            // JNGE: نفس JL
            case 'jnge': {
                if (flags.sf !== flags.of) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }
            // JNG: نفس JLE
            case 'jng': {
                if (flags.zf === 1 || flags.sf !== flags.of) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }
            // JNBE: نفس JA
            case 'jnbe': {
                if (flags.cf === 0 && flags.zf === 0) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }
            // JNA: نفس JBE
            case 'jna': {
                if (flags.cf === 1 || flags.zf === 1) {
                    regs.ip = (op[0].type === 'label') ? op[0].address : getValue(op[0]);
                    jumped = true;
                }
                break;
            }

            default:
                break;
        }

        if (!jumped) {
            regs.ip++;
        }

        return {
            halted: halted,
            line: instr.sourceLine,
            mnemonic: instr.mnemonic
        };
    }

    // نسخة من حالة المعالج (مسجلات + Flags) للعرض في الواجهة
    function getState() {
        return {
            regs: { ...regs },
            flags: { ...flags },
            halted,
            stepCount
        };
    }

    // الوصول لمصفوفة الذاكرة الكاملة
    function getMemory() { return memory; }
    // نسخة من قيم بورتات الإدخال/الإخراج
    function getIOPorts() { return { ...ioPorts }; }
    // هل توقف البرنامج؟
    function isHalted() { return halted; }
    // البرنامج المحمّل حالياً (ناتج الـ Assembler)
    function getProgram() { return program; }

    // ضبط قيمة بورت الإدخال (مثل البورت 1 من لوحة I/O)
    function setInputPort(port, val) {
        ioPorts[port] = val & 0xFF;
    }

    // هل البرنامج ينتظر ضغطة مفتاح (INT 21h AH=01h)؟
    function isBlockedOnInput() {
        if (halted || !program) return false;
        if (regs.ip >= program.instructions.length) return false;
        let instr = program.instructions[regs.ip];
        if (!instr || instr.mnemonic !== 'int') return false;
        if (getValue(instr.operands[0]) !== 0x21) return false;
        if (getReg8('ah') !== 0x01) return false;
        return !!(onConsoleReady && !onConsoleReady());
    }

    // INT 21h AH=02h: كتابة حرف DL على الطرفية
    function dosWriteChar(ch) {
        ch = ch & 0xFF;
        if (!onConsoleWrite) return;
        if (ch === 0x0A) {
            onConsoleWrite(0x0D);
            onConsoleWrite(0x0A);
        } else {
            onConsoleWrite(ch);
        }
    }

    // INT 21h AH=01h: قراءة حرف من الطرفية وإظهاره
    function dosEchoInput(ch) {
        ch = ch & 0xFF;
        if (!onConsoleWrite) return;
        if (ch === 0x0D) {
            onConsoleWrite(0x0D);
            onConsoleWrite(0x0A);
        } else {
            dosWriteChar(ch);
        }
    }

    // INT 21h AH=09h: كتابة النص المنتهي بـ $ من DS:DX
    function dosWriteString() {
        if (!memory) return;
        let addr = (regs.ds + regs.dx) & 0xFFFF;
        for (let i = 0; i < 4096; i++) {
            let b = memory[addr] || 0;
            if (b === 0x24) break;
            dosWriteChar(b);
            addr = (addr + 1) & 0xFFFF;
        }
    }

    // تسجيل دالة تُستدعى عند كل OUT (تُربط بالواجهة)
    function setOnPortWrite(cb) { onPortWrite = cb; }
    // تسجيل دالة تُستدعى عند كل IN
    function setOnPortRead(cb) { onPortRead = cb; }
    // تسجيل دالة تُستدعى عند انتهاء البرنامج
    function setOnHalt(cb) { onHalt = cb; }
    // تسجيل دوال الكتابة/القراءة/الجاهزية للطرفية
    function setOnConsole(handlers) {
        handlers = handlers || {};
        onConsoleWrite = handlers.write || null;
        onConsoleRead = handlers.read || null;
        onConsoleReady = handlers.ready || null;
    }
    // أقصى عدد خطوات قبل الإيقاف (حماية من الحلقات اللانهائية)
    function setMaxSteps(n) { maxSteps = n; }

    // أخذ لقطة كاملة لحالة المعالج (تُستخدم في Step Back)
    function createSnapshot() {
        if (!memory) return null;
        return {
            regs: { ...regs },
            flags: { ...flags },
            mem: new Uint8Array(memory),
            ioPorts: { ...ioPorts },
            halted: halted,
            stepCount: stepCount,
            directionFlag: directionFlag
        };
    }

    // استرجاع لقطة محفوظة (التراجع خطوة)
    function restoreSnapshot(snap) {
        if (!snap) return;
        Object.assign(regs, snap.regs);
        Object.assign(flags, snap.flags);
        memory.set(snap.mem);
        Object.assign(ioPorts, snap.ioPorts);
        halted = snap.halted;
        stepCount = snap.stepCount;
        directionFlag = snap.directionFlag || 0;
    }

    // قراءة محتويات المكدس لعرضها في لوحة Stack
    function getStackEntries(count) {
        let entries = [];
        let initSP = 0x0100;
        let sp = regs.sp;
        let ssBase = regs.ss;
        for (let addr = sp; addr < initSP && entries.length < count; addr += 2) {
            let physAddr = (ssBase + addr) & 0xFFFF;
            let val = memory[physAddr] | (memory[(physAddr + 1) & 0xFFFF] << 8);
            entries.push({ address: addr, value: val, isSP: addr === sp });
        }
        return entries;
    }

    init();

    return {
        init, loadProgram, reset, step,
        getState, getMemory, getIOPorts, isHalted, getProgram,
        setInputPort, setOnPortWrite, setOnPortRead, setOnHalt, setOnConsole, setMaxSteps,
        getStackEntries, getReg8, getReg16, setReg8, setReg16,
        pushStack, popStack, portRead, portWrite,
        createSnapshot, restoreSnapshot, isBlockedOnInput
    };
})();
