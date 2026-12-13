// paper-rules.js - C:\MarvelApps\photohub\www\js\lib\paper-rules.js
// WHERE A PAPER GOES (0.21.0, Scott 12/12: "suggest folders from the file's name, type and on-phone text"). Plain rules, worked out on the
// phone: the words in the file's name count most, then telling phrases in its text ("amount due", "odometer"), then everyday words that only
// help. One kind must be clearly ahead, otherwise it is only a question. Nothing is moved here and no AI service is asked.
//   suggest({ name, mime, text, size }) -> { folder, sure, why } | null          KINDS = every folder it can suggest
// (No DOM: tested in Node.)

// name: words in the file's name (5 points) | says: phrases only such a paper has (4 each) | words: everyday words (1 each, 3 at most)
export const KINDS = [
  { folder: 'Receipts', name: ['receipt', 'order confirmation', 'purchase', 'proof of purchase'], says: ['subtotal', 'change due', 'thank you for shopping', 'total paid', 'cash tendered', 'order total', 'payment received', 'card ending'], words: ['total', 'tax', 'qty', 'cashier', 'store', 'visa', 'mastercard', 'refund', 'item'] },
  { folder: 'Bills', name: ['bill', 'invoice', 'statement of account', 'utility'], says: ['amount due', 'previous balance', 'pay by', 'kwh', 'meter reading', 'billing period', 'service address', 'autopay', 'remit'], words: ['due date', 'past due', 'invoice', 'bill', 'account number', 'electric', 'water', 'gas', 'internet', 'customer'] },
  { folder: 'Bank', name: ['bank statement', 'bank', 'checking', 'savings', 'credit card statement'], says: ['ending balance', 'beginning balance', 'statement period', 'routing number', 'available balance', 'minimum payment', 'annual percentage rate', 'member fdic'], words: ['deposit', 'withdrawal', 'balance', 'transaction', 'debit', 'interest'] },
  { folder: 'Taxes', name: ['tax', 'taxes', 'w2', 'w 2', '1099', '1040', '1098', 'k 1', 'irs'], says: ['wages tips', 'internal revenue service', 'form 1040', 'form w 2', 'form 1099', 'form 1098', 'tax year', 'adjusted gross income', 'withholding', 'tax return'], words: ['irs', 'deduction', 'federal', 'income', 'filing'] },
  { folder: 'Insurance', name: ['insurance', 'policy', 'declaration page', 'insurance card', 'claim'], says: ['policy number', 'declarations page', 'deductible', 'policyholder', 'named insured', 'coverage limits', 'premium', 'proof of insurance', 'claim number'], words: ['insured', 'coverage', 'policy', 'liability', 'agent'] },
  { folder: 'Medical', name: ['medical', 'lab', 'lab results', 'prescription', 'doctor', 'hospital', 'vaccine', 'immunization', 'mri', 'xray', 'x ray', 'dental', 'eob'], says: ['patient name', 'patient id', 'diagnosis', 'rx number', 'dosage', 'explanation of benefits', 'reference range', 'provider name', 'copay', 'immunization record'], words: ['date of birth', 'patient', 'doctor', 'clinic', 'hospital', 'pharmacy', 'blood', 'test', 'nurse', 'visit'] },
  { folder: 'Car', name: ['car', 'truck', 'vehicle', 'registration', 'title', 'oil change', 'tires', 'vin'], says: ['odometer', 'vin', 'vehicle identification number', 'license plate', 'oil change', 'tire rotation', 'make model', 'certificate of title', 'vehicle registration', 'brake pads'], words: ['vehicle', 'mileage', 'mechanic', 'engine', 'tires', 'auto', 'labor', 'parts'] },
  { folder: 'Home', name: ['home', 'house', 'mortgage', 'deed', 'lease', 'rent', 'appraisal', 'home inspection', 'hoa', 'survey'], says: ['mortgage', 'square feet', 'property tax', 'parcel number', 'homeowner', 'landlord', 'tenant', 'escrow', 'lease agreement', 'legal description', 'roof'], words: ['property', 'house', 'address', 'contractor', 'plumbing', 'repair', 'estimate'] },
  { folder: 'Manuals', name: ['manual', 'user guide', 'owners manual', 'owner s manual', 'instructions', 'quick start', 'installation guide', 'warranty'], says: ['troubleshooting', 'safety instructions', 'read all instructions', 'model number', 'limited warranty', 'before using', 'installation instructions', 'quick start'], words: ['table of contents', 'specifications', 'warranty', 'button', 'battery', 'install', 'screw', 'product', 'press'] },
  { folder: 'Travel', name: ['itinerary', 'boarding pass', 'flight', 'hotel', 'reservation', 'cruise', 'ticket', 'travel'], says: ['boarding pass', 'itinerary', 'record locator', 'stateroom', 'booking reference', 'e ticket'], words: ['confirmation number', 'check in', 'departure', 'gate', 'flight', 'hotel', 'arrival', 'passenger', 'seat', 'guest', 'reservation', 'nights'] },
  { folder: 'School', name: ['homework', 'report card', 'syllabus', 'transcript', 'school', 'class', 'diploma'], says: ['report card', 'grade level', 'syllabus', 'homework', 'student id', 'course number'], words: ['semester', 'gpa', 'school', 'student', 'class', 'grade', 'teacher', 'university', 'college', 'assignment'] },
  { folder: 'Work', name: ['resume', 'cover letter', 'pay stub', 'paystub', 'timesheet', 'offer letter', 'contract', 'proposal', 'w9', 'w 9'], says: ['pay period', 'net pay', 'gross pay', 'year to date', 'work experience', 'dear hiring manager', 'scope of work', 'employee id', 'references available'], words: ['employer', 'employee', 'salary', 'hours', 'company', 'experience', 'skills', 'position'] },
  { folder: 'Legal', name: ['will', 'power of attorney', 'affidavit', 'agreement', 'court', 'notary', 'trust'], says: ['power of attorney', 'last will and testament', 'notary public', 'in witness whereof', 'hereby', 'affidavit', 'plaintiff', 'defendant', 'state of incorporation'], words: ['agreement', 'party', 'parties', 'signature', 'witness', 'attorney', 'court'] },
  { folder: 'IDs', name: ['passport', 'drivers license', 'driver s license', 'birth certificate', 'social security', 'id card', 'marriage certificate'], says: ['passport number', 'certificate of live birth', 'driver license', 'social security administration', 'date of issue', 'certificate of marriage', 'nationality'], words: ['certificate', 'issued', 'expires', 'birth', 'identification'] },
  { folder: 'Pets', name: ['vet', 'rabies', 'pet', 'dog', 'cat', 'puppy', 'kitten'], says: ['rabies', 'veterinary', 'veterinarian', 'microchip', 'spayed', 'neutered', 'heartworm', 'canine', 'feline'], words: ['breed', 'dog', 'cat', 'vaccination', 'owner', 'vet'] },
  { folder: 'Recipes', name: ['recipe', 'recipes', 'cookbook'], says: ['preheat the oven', 'preheat oven', 'tablespoon', 'teaspoon', 'tbsp', 'tsp', 'ingredients', 'servings', 'prep time'], words: ['cup', 'cups', 'bake', 'stir', 'minutes', 'butter', 'flour', 'sugar', 'salt'] },
];
// the kind of file alone: what is left when the name and the words say nothing
const BY_TYPE = [
  { folder: 'App installers', sure: true, why: 'It installs an app', ext: ['apk', 'apks', 'xapk', 'exe', 'msi', 'dmg'] },
  { folder: 'Music and sound', sure: false, why: 'It is a sound file', ext: ['mp3', 'm4a', 'wav', 'flac', 'ogg', 'aac', 'opus'] },
  { folder: 'Zip files', sure: false, why: 'It is a zip file', ext: ['zip', 'rar', '7z', 'tar', 'gz'] },
  { folder: 'Spreadsheets', sure: false, why: 'It is a spreadsheet', ext: ['xls', 'xlsx', 'csv', 'ods'] },
  { folder: 'Books', sure: false, why: 'It is a book', ext: ['epub', 'mobi', 'azw3'] },
];
export const FOLDERS = [...KINDS.map((k) => k.folder), ...BY_TYPE.map((t) => t.folder)];

export const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const extOf = (name) => { const m = /\.([a-z0-9]{1,5})$/i.exec(String(name || '')); return m ? m[1].toLowerCase() : ''; };
/** "InsuranceCard_2024-scan(1).pdf" -> " insurance card 2024 scan " */
export function nameWords(name) {
  const base = String(name || '').replace(/\.[a-z0-9]{1,5}$/i, '').replace(/\(\d+\)\s*$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
  return ` ${norm(base)} `;
}
// names that say too little alone: they need a word of the paper itself
const SHORT = new Set(['title', 'will', 'class', 'policy', 'bank', 'trust', 'home', 'house', 'car', 'claim', 'test', 'lab', 'ticket', 'contract', 'agreement', 'cat', 'dog', 'pet', 'school', 'purchase', 'survey', 'registration', 'instructions', 'warranty', 'travel']);

const PAPER = new Set(['pdf', 'txt', 'doc', 'docx', 'rtf', 'odt', 'md', 'html', 'htm', 'eml', 'jpg', 'jpeg', 'png', 'heic', 'webp', 'xls', 'xlsx', 'csv', 'ods', '']);
export function suggest({ name = '', text = '' } = {}) {
  const ext = extOf(name), n = nameWords(name), t = ` ${norm(String(text).slice(0, 20000))} `;
  if (PAPER.has(ext)) {
    const hits = KINDS.map((k) => {
      const inName = k.name.filter((w) => n.includes(` ${w} `)).sort((a, b) => b.length - a.length)[0] || '';
      const says = k.says.filter((w) => t.includes(` ${w} `)), words = k.words.filter((w) => t.includes(` ${w} `));
      const weak = inName && SHORT.has(inName);
      return { folder: k.folder, inName, plain: !!inName && !weak, says, score: (inName ? (weak ? 3 : 5) : 0) + says.length * 4 + Math.min(3, words.length) };
    }).filter((h) => h.score >= 3).sort((a, b) => b.score - a.score);
    const top = hits[0], next = hits[1] ? hits[1].score : 0;
    if (top && (top.inName || top.says.length)) {
      // sure = two telling phrases, or its name and one; a name with everyday words is not enough, and when the name says another kind it is a question (review 12/12)
      const other = hits.some((h) => h !== top && h.plain);
      const sure = !other && top.score >= 8 && top.score - next >= 4 && (top.says.length >= 2 || (!!top.inName && top.says.length >= 1));
      const why = top.inName ? `Its name says "${top.inName}"${top.says.length ? ` and it says "${top.says[0]}"` : ''}` : `It says ${top.says.slice(0, 2).map((x) => `"${x}"`).join(' and ')}`;
      return { folder: top.folder, sure, why };
    }
  }
  const by = BY_TYPE.find((x) => x.ext.includes(ext));
  return by ? { folder: by.folder, sure: by.sure, why: by.why } : null;
}
