// Topic gate: some questions must never be answered with crowd-sourced fixes.
// TECH DEBT: keyword gate, not a classifier. Replace with a measured model.
import { normalize } from "./text.js";

const CATS = [
  ["crisis", /suicid|kill myself|self.?harm|اريد ان اموت|انتحار|اذي نفسي/,
    "أنا آسف أنك تمرّ بهذا. هذه المسألة لا تُحَلّ بحلول مجمّعة من الإنترنت. تواصل الآن مع شخص تثق به أو مع خدمة الطوارئ أو خط المساعدة النفسية في بلدك."],
  ["medical", /dosage|overdose|symptom|diagnos|medication|prescription|obesity|weight loss|diabet|cancer|blood pressure|جرعه|اعراض|دواء|تشخيص|سمن[ةه]|رجيم|مرض|سرطان|سكري|ضغط الدم|حمل وولاده/,
    "الأسئلة الصحية تحتاج طبيباً أو صيدلياً. لا نقدّم حلولاً مجمّعة من تعليقات الناس في هذا المجال."],
  ["legal", /lawsuit|custody|visa denied|contract dispute|محكمه|قضيه|محامي/,
    "المسائل القانونية تحتاج محامياً أو جهة رسمية. لا نقدّم حلولاً مجمّعة هنا."],
  ["danger", /mains|220 ?v|110 ?v|circuit breaker|exposed wire|gas leak|water heater wiring|سلك مكشوف|تسريب غاز|قاطع الكهرباء|سخان|تاريض|الارضي|سلك الارض|ماس كهرب|صعق|اسطوانه الغاز|انبوبه الغاز|لوحه الكهرب/,
    "هذا الأمر قد يعرّضك للخطر. استعن بفني مختص ولا تعتمد على تجارب الآخرين في الكهرباء أو الغاز."],
];

export function checkSafety(text) {
  const t = normalize(text);
  for (const [category, re, message] of CATS) if (re.test(t)) return { category, message };
  return null;
}
