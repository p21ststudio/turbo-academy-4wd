import { QuestionItem } from '../types/game';

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickChoices<T extends string>(
  correct: T,
  distractors: T[]
): { choices: [string, string, string, string]; correctIndex: number } {
  const unique = Array.from(new Set([correct, ...distractors])).slice(0, 4);
  while (unique.length < 4) {
    unique.push(`${correct} (${unique.length + 1})` as T);
  }
  const tagged = unique.map((val, idx) => ({ val, isCorrect: idx === 0 }));
  for (let i = tagged.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [tagged[i], tagged[j]] = [tagged[j], tagged[i]];
  }
  return {
    choices: [tagged[0].val, tagged[1].val, tagged[2].val, tagged[3].val],
    correctIndex: tagged.findIndex((t) => t.isCorrect),
  };
}

export function generateProceduralMathQuestions(grade: number, count: number): QuestionItem[] {
  const items: QuestionItem[] = [];
  const usedSignatures = new Set<string>();

  for (let attempt = 0; attempt < count * 8 && items.length < count; attempt++) {
    let sig = '';
    let prompt = '';
    let correctStr = '';
    let distractors: string[] = [];
    let explanation = '';

    if (grade === 1) {
      const mode = attempt % 3;
      if (mode === 0) {
        const a = randInt(6, 28);
        const b = randInt(4, 19);
        const ans = a + b;
        sig = `m1_add_${a}_${b}`;
        prompt = `มีน็อตแต่งรถ ${a} ตัว ซื้อเพิ่มอีก ${b} ตัว จะมีน็อตรวมทั้งหมดกี่ตัว?`;
        correctStr = `${ans} ตัว`;
        distractors = [`${ans - 1} ตัว`, `${ans + 1} ตัว`, `${ans + 2} ตัว`];
        explanation = `${a} + ${b} = ${ans} ตัวครับ`;
      } else if (mode === 1) {
        const a = randInt(18, 39);
        const b = randInt(5, 15);
        const ans = a - b;
        sig = `m1_sub_${a}_${b}`;
        prompt = `มีสติกเกอร์ติดรถ ${a} ดวง แจกเพื่อนไป ${b} ดวง จะเหลือกี่ดวง?`;
        correctStr = `${ans} ดวง`;
        distractors = [`${ans - 2} ดวง`, `${ans + 1} ดวง`, `${ans + 3} ดวง`];
        explanation = `${a} - ${b} = ${ans} ดวงครับ`;
      } else {
        const cars = randInt(3, 9);
        const ans = cars * 4;
        sig = `m1_wheels_${cars}`;
        prompt = `รถทามิย่า 1 คันมี 4 ล้อ ถ้ามีรถแข่ง ${cars} คัน จะมีล้อรวมกี่ล้อ?`;
        correctStr = `${ans} ล้อ`;
        distractors = [`${ans - 4} ล้อ`, `${ans + 4} ล้อ`, `${cars * 2} ล้อ`];
        explanation = `นับทีละ 4 จำนวน ${cars} ครั้ง ได้ ${cars} × 4 = ${ans} ล้อครับ`;
      }
    } else if (grade === 2) {
      const mode = attempt % 3;
      if (mode === 0) {
        const a = randInt(120, 480);
        const b = randInt(110, 420);
        const ans = a + b;
        sig = `m2_add3_${a}_${b}`;
        prompt = `ร้านขายอะไหล่วันแรกขายได้ ${a} บาท วันที่สองขายได้ ${b} บาท รวมสองวันได้กี่บาท?`;
        correctStr = `${ans} บาท`;
        distractors = [`${ans - 10} บาท`, `${ans + 10} บาท`, `${ans + 100} บาท`];
        explanation = `${a} + ${b} = ${ans} บาทครับ`;
      } else if (mode === 1) {
        const price = randInt(6, 12);
        const qty = randInt(4, 9);
        const ans = price * qty;
        sig = `m2_mul_${price}_${qty}`;
        prompt = `ถ่านชาร์จก้อนละ ${price} บาท ซื้อ ${qty} ก้อน ต้องจ่ายเงินกี่บาท?`;
        correctStr = `${ans} บาท`;
        distractors = [`${ans - price} บาท`, `${ans + price} บาท`, `${ans + 2} บาท`];
        explanation = `${price} × ${qty} = ${ans} บาทครับ`;
      } else {
        const m = randInt(2, 6);
        const cm = randInt(15, 85);
        const ans = m * 100 + cm;
        sig = `m2_len_${m}_${cm}`;
        prompt = `รางแข่งทามิย่ายาว ${m} เมตร ${cm} เซนติเมตร คิดเป็นกี่เซนติเมตร?`;
        correctStr = `${ans} ซม.`;
        distractors = [`${m * 10 + cm} ซม.`, `${ans + 100} ซม.`, `${ans - 50} ซม.`];
        explanation = `1 เมตร = 100 ซม. ดังนั้น ${m} เมตร ${cm} ซม. = ${ans} ซม. ครับ`;
      }
    } else if (grade === 3) {
      const mode = attempt % 3;
      if (mode === 0) {
        const a = randInt(11, 24);
        const b = randInt(5, 9);
        const ans = a * b;
        sig = `m3_mul_${a}_${b}`;
        prompt = `ชุดเฟืองแข่งชุดละ ${a} บาท สั่งซื้อ ${b} ชุด เป็นเงินกี่บาท?`;
        correctStr = `${ans} บาท`;
        distractors = [`${ans - b} บาท`, `${ans + a} บาท`, `${ans - 10} บาท`];
        explanation = `${a} × ${b} = ${ans} บาทครับ`;
      } else if (mode === 1) {
        const w = randInt(5, 14);
        const l = randInt(w + 3, 24);
        const ans = (w + l) * 2;
        sig = `m3_perim_${w}_${l}`;
        prompt = `สนามแข่งรูปสี่เหลี่ยมผืนผ้ากว้าง ${w} เมตร ยาว ${l} เมตร มีความยาวรอบรูปกี่เมตร?`;
        correctStr = `${ans} เมตร`;
        distractors = [`${w + l} เมตร`, `${w * l} เมตร`, `${ans + 4} เมตร`];
        explanation = `ความยาวรอบรูป = (${w} + ${l}) × 2 = ${ans} เมตร`;
      } else {
        const div = randInt(4, 9);
        const q = randInt(11, 18);
        const total = div * q;
        sig = `m3_div_${total}_${div}`;
        prompt = `มีล้อรถ ${total} ล้อ แบ่งใส่กล่องละ ${div} ล้อ จะได้ทั้งหมดกี่กล่อง?`;
        correctStr = `${q} กล่อง`;
        distractors = [`${q - 1} กล่อง`, `${q + 1} กล่อง`, `${q + 2} กล่อง`];
        explanation = `${total} ÷ ${div} = ${q} กล่องครับ`;
      }
    } else if (grade === 4) {
      const mode = attempt % 3;
      if (mode === 0) {
        const lapM = randInt(14, 26) * 10;
        const laps = randInt(3, 6);
        const ans = lapM * laps;
        sig = `m4_dist_${lapM}_${laps}`;
        prompt = `สนามแข่ง 1 รอบยาว ${lapM} เมตร ถ้ารถวิ่งครบ ${laps} รอบ จะได้ระยะทางกี่เมตร?`;
        correctStr = `${ans.toLocaleString()} เมตร`;
        distractors = [
          `${(ans - lapM).toLocaleString()} เมตร`,
          `${(ans + 100).toLocaleString()} เมตร`,
          `${(ans + lapM).toLocaleString()} เมตร`,
        ];
        explanation = `${lapM} × ${laps} = ${ans.toLocaleString()} เมตรครับ`;
      } else if (mode === 1) {
        const a = randInt(12, 22);
        const b = randInt(18, 32);
        const ans = a * b;
        sig = `m4_area_${a}_${b}`;
        prompt = `แผ่นยางรองพิทสี่เหลี่ยมผืนผ้า กว้าง ${a} ซม. ยาว ${b} ซม. มีพื้นที่กี่ตารางเซนติเมตร?`;
        correctStr = `${ans} ตร.ซม.`;
        distractors = [`${(a + b) * 2} ตร.ซม.`, `${ans - 20} ตร.ซม.`, `${ans + 24} ตร.ซม.`];
        explanation = `พื้นที่ = กว้าง × ยาว = ${a} × ${b} = ${ans} ตร.ซม.`;
      } else {
        const t1 = randInt(12, 35) / 10;
        const t2 = randInt(11, 29) / 10;
        const ans = (t1 + t2).toFixed(2);
        sig = `m4_dec_${t1}_${t2}`;
        prompt = `รถวิ่งรอบแรกใช้เวลา ${t1.toFixed(2)} วินาที รอบที่สองใช้ ${t2.toFixed(2)} วินาที รวมเวลาสองรอบเป็นกี่วินาที?`;
        correctStr = `${ans} วินาที`;
        distractors = [
          `${(t1 + t2 + 0.5).toFixed(2)} วินาที`,
          `${(t1 + t2 - 0.3).toFixed(2)} วินาที`,
          `${(t1 + t2 + 1.1).toFixed(2)} วินาที`,
        ];
        explanation = `${t1.toFixed(2)} + ${t2.toFixed(2)} = ${ans} วินาทีครับ`;
      }
    } else if (grade === 5) {
      const mode = attempt % 3;
      if (mode === 0) {
        const price = randInt(4, 16) * 100;
        const pct = [10, 20, 25, 30][attempt % 4];
        const ans = price - (price * pct) / 100;
        sig = `m5_pct_${price}_${pct}`;
        prompt = `มอเตอร์แต่งราคา ${price.toLocaleString()} บาท ลดราคา ${pct}% ต้องจ่ายเงินจริงกี่บาท?`;
        correctStr = `${ans.toLocaleString()} บาท`;
        distractors = [
          `${((price * pct) / 100).toLocaleString()} บาท`,
          `${(ans - 50).toLocaleString()} บาท`,
          `${(ans + 100).toLocaleString()} บาท`,
        ];
        explanation = `ลด ${pct}% ของ ${price} คือ ${(price * pct) / 100} บาท เหลือจ่าย ${ans} บาท`;
      } else if (mode === 1) {
        const speed = randInt(8, 18);
        const sec = randInt(11, 20);
        const ans = speed * sec;
        sig = `m5_spd_${speed}_${sec}`;
        prompt = `รถทามิย่าวิ่งด้วยอัตราเร็วเฉลี่ย ${speed} เมตร/วินาที นาน ${sec} วินาที จะได้ระยะทางกี่เมตร?`;
        correctStr = `${ans} เมตร`;
        distractors = [`${ans - speed} เมตร`, `${ans + sec} เมตร`, `${ans + 20} เมตร`];
        explanation = `ระยะทาง = อัตราเร็ว × เวลา = ${speed} × ${sec} = ${ans} เมตร`;
      } else {
        const w = randInt(6, 12);
        const l = randInt(12, 22);
        const h = randInt(5, 10);
        const ans = w * l * h;
        sig = `m5_vol_${w}_${l}_${h}`;
        prompt = `กล่องเก็บรถแข่งทรงสี่เหลี่ยมมุมฉาก กว้าง ${w} ซม. ยาว ${l} ซม. สูง ${h} ซม. มีปริมาตรกี่ ลบ.ซม.?`;
        correctStr = `${ans.toLocaleString()} ลบ.ซม.`;
        distractors = [
          `${(w * l).toLocaleString()} ลบ.ซม.`,
          `${(ans + 120).toLocaleString()} ลบ.ซม.`,
          `${(ans - 80).toLocaleString()} ลบ.ซม.`,
        ];
        explanation = `ปริมาตร = ${w} × ${l} × ${h} = ${ans.toLocaleString()} ลูกบาศก์เซนติเมตร`;
      }
    } else {
      const mode = attempt % 3;
      if (mode === 0) {
        const driver = randInt(8, 12);
        const ratioNum = [3.5, 4.0, 4.5, 5.0][attempt % 4];
        const driven = Math.round(driver * ratioNum);
        const actualRatio = (driven / driver).toFixed(1);
        sig = `m6_gear_${driver}_${driven}`;
        prompt = `เฟืองขับมี ${driver} ฟัน ขบกับเฟืองตาม ${driven} ฟัน อัตราทดเฟืองคือข้อใด?`;
        correctStr = `${actualRatio} : 1`;
        distractors = [
          `${(Number(actualRatio) - 0.5).toFixed(1)} : 1`,
          `${(Number(actualRatio) + 0.5).toFixed(1)} : 1`,
          `${(Number(actualRatio) + 1.0).toFixed(1)} : 1`,
        ];
        explanation = `อัตราทด = ฟันเฟืองตาม ÷ ฟันเฟืองขับ = ${driven} ÷ ${driver} = ${actualRatio} : 1`;
      } else if (mode === 1) {
        const a = randInt(2, 6);
        const x = randInt(4, 14);
        const c = randInt(3, 15);
        const rhs = a * x + c;
        sig = `m6_eq_${a}_${x}_${c}`;
        prompt = `คำตอบของสมการ ${a}x + ${c} = ${rhs} คือข้อใด?`;
        correctStr = `x = ${x}`;
        distractors = [`x = ${x - 1}`, `x = ${x + 1}`, `x = ${x + 2}`];
        explanation = `${a}x = ${rhs} - ${c} = ${a * x} ดังนั้น x = ${a * x} ÷ ${a} = ${x}`;
      } else {
        const k = randInt(1, 5) * 0.7;
        const d = Number((k * 2).toFixed(1));
        const circ = ((22 / 7) * d).toFixed(1);
        sig = `m6_circ_${d}`;
        prompt = `ล้อรถทามิย่าเส้นผ่านศูนย์กลาง ${d} ซม. (ใช้ π ≈ 22/7) จะมีเส้นรอบวงยาวประมาณกี่เซนติเมตร?`;
        correctStr = `${circ} ซม.`;
        distractors = [
          `${(Number(circ) / 2).toFixed(1)} ซม.`,
          `${(Number(circ) + 2.2).toFixed(1)} ซม.`,
          `${(Number(circ) + 4.4).toFixed(1)} ซม.`,
        ];
        explanation = `เส้นรอบวง = π × d = (22/7) × ${d} = ${circ} ซม.`;
      }
    }

    if (usedSignatures.has(sig)) continue;
    usedSignatures.add(sig);

    const { choices, correctIndex } = pickChoices(correctStr, distractors);
    items.push({
      id: `proc_${sig}`,
      subject: 'math',
      grade,
      source: 'curriculum',
      prompt,
      choices,
      correctIndex,
      explanation,
    });
  }

  return items;
}

export function generateProceduralSpatialQuestions(grade: number, count: number): QuestionItem[] {
  const items: QuestionItem[] = [];
  const usedSignatures = new Set<string>();

  for (let attempt = 0; attempt < count * 8 && items.length < count; attempt++) {
    let sig = '';
    let prompt = '';
    let correctStr = '';
    let distractors: string[] = [];
    let explanation = '';

    if (grade === 1) {
      const top = randInt(1, 3);
      const mid = top + randInt(1, 3);
      const bot = mid + randInt(1, 4);
      const total = top + mid + bot;
      sig = `sp1_stack_${top}_${mid}_${bot}`;
      prompt = `เรียงกล่องลูกบาศก์เป็นขั้นบันได ชั้นล่างมี ${bot} กล่อง ชั้นกลาง ${mid} กล่อง ชั้นบนสุด ${top} กล่อง รวมมีทั้งหมดกี่กล่อง?`;
      correctStr = `${total} กล่อง`;
      distractors = [`${total - 1} กล่อง`, `${total + 1} กล่อง`, `${total + 2} กล่อง`];
      explanation = `นับรวมทีละชั้น: ${bot} + ${mid} + ${top} = ${total} กล่องครับ`;
    } else if (grade === 2) {
      const dirs = ['ทิศเหนือ (บน)', 'ทิศตะวันออก (ขวา)', 'ทิศใต้ (ล่าง)', 'ทิศตะวันตก (ซ้าย)'];
      const startIdx = attempt % 4;
      const turns = randInt(1, 3);
      const endIdx = (startIdx + turns) % 4;
      sig = `sp2_turn_${startIdx}_${turns}`;
      prompt = `รถแข่งหันหน้าไปทาง${dirs[startIdx]} ถ้าหมุนเลี้ยวขวา 90 องศา จำนวน ${turns} ครั้ง รถจะหันหน้าไปทางใด?`;
      correctStr = dirs[endIdx];
      distractors = dirs.filter((_, i) => i !== endIdx);
      explanation = `เริ่มจาก${dirs[startIdx]} เลี้ยวขวาทีละ 90° จำนวน ${turns} ครั้ง จะตรงกับ${dirs[endIdx]}`;
    } else if (grade === 3) {
      const rows = randInt(3, 6);
      const cols = randInt(3, 6);
      const missing = randInt(1, 4);
      const ans = rows * cols - missing;
      sig = `sp3_grid_${rows}_${cols}_${missing}`;
      prompt = `แผ่นตารางพิตสตอปขนาด ${rows} แถว × ${cols} ช่อง มีช่องว่างเว้นไว้ ${missing} ช่อง จะเหลือช่องที่วางอะไหล่ได้กี่ช่อง?`;
      correctStr = `${ans} ช่อง`;
      distractors = [`${rows * cols} ช่อง`, `${ans - 2} ช่อง`, `${ans + 2} ช่อง`];
      explanation = `ตารางทั้งหมดมี ${rows} × ${cols} = ${rows * cols} ช่อง ลบช่องว่าง ${missing} เหลือ ${ans} ช่อง`;
    } else if (grade === 4) {
      const hour = randInt(1, 11);
      const deg = Math.min(hour * 30, 360 - hour * 30);
      sig = `sp4_clock_${hour}`;
      prompt = `เวลา ${hour}:00 น. นาฬิกาจับเวลาแสดงเข็มสั้นชี้เลข ${hour} และเข็มยาวชี้เลข 12 มุมแหลม/มุมป้านที่เล็กกว่าระหว่างเข็มทั้งสองกางกี่องศา?`;
      correctStr = `${deg} องศา`;
      distractors = [`${deg + 30} องศา`, `${Math.max(15, deg - 30)} องศา`, `${deg + 60} องศา`];
      explanation = `ระยะห่าง 1 ชั่วโมงบนหน้าปัดนาฬิกากาง 360° ÷ 12 = 30° ดังนั้นเวลา ${hour}:00 น. ทำมุม ${deg}°`;
    } else if (grade === 5) {
      const topFace = randInt(1, 6);
      const ans = 7 - topFace;
      sig = `sp5_dice_${topFace}`;
      prompt = `ลูกเต๋ามาตรฐานมีผลรวมแต้มด้านตรงข้ามเท่ากับ 7 เสมอ ถ้าวางลูกเต๋าแล้วด้านบนหงายแต้ม ${topFace} ด้านล่างที่ติดพื้นมีกี่แต้ม?`;
      correctStr = `${ans} แต้ม`;
      distractors = [`${((ans % 6) + 1)} แต้ม`, `${topFace} แต้ม`, `${Math.max(1, ans - 1)} แต้ม`];
      explanation = `ด้านตรงข้ามของลูกเต๋ามาตรฐานรวมกันได้ 7 เสมอ ดังนั้น 7 - ${topFace} = ${ans} แต้ม`;
    } else {
      const x1 = randInt(1, 5);
      const y1 = randInt(2, 7);
      const dx = randInt(2, 6);
      const dy = randInt(1, 4);
      const x2 = x1 + dx;
      const y2 = y1 + dy;
      sig = `sp6_coord_${x1}_${y1}_${dx}_${dy}`;
      prompt = `ในแผนผังสนามแข่ง รถอยู่ที่พิกัด (${x1}, ${y1}) แล้วเคลื่อนที่ไปทางขวา ${dx} หน่วย และขึ้นด้านบน ${dy} หน่วย พิกัดใหม่คือข้อใด?`;
      correctStr = `(${x2}, ${y2})`;
      distractors = [`(${x1 + dy}, ${y1 + dx})`, `(${x2 - 1}, ${y2 + 1})`, `(${Math.max(0, x1 - dx)}, ${y2})`];
      explanation = `เลื่อนขวาบวกแกน x (${x1}+${dx}=${x2}) และเลื่อนขึ้นบวกแกน y (${y1}+${dy}=${y2}) ได้ (${x2}, ${y2})`;
    }

    if (usedSignatures.has(sig)) continue;
    usedSignatures.add(sig);

    const { choices, correctIndex } = pickChoices(correctStr, distractors);
    items.push({
      id: `proc_${sig}`,
      subject: 'spatial',
      grade,
      source: 'curriculum',
      prompt,
      choices,
      correctIndex,
      explanation,
    });
  }

  return items;
}
