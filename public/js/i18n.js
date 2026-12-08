// English and Arabic text for the whole app.
// The interface mirrors right-to-left in Arabic; floor plans never mirror (they stay true to the room).
// Numbers stay in Western digits, as is usual in the UAE. Prices read "AED 1,250" / "1,250 درهم".

const KEY = "arcasa.lang";
const saved = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();
const guess = (navigator.language || "en").toLowerCase().startsWith("ar") ? "ar" : "en";
export const lang = saved === "ar" || saved === "en" ? saved : guess;
export const isAr = lang === "ar";

export function setLang(l) {
  try { localStorage.setItem(KEY, l); } catch { /* storage blocked: the choice lasts this visit only */ }
  location.reload();
}

/* ---------- counted nouns (Arabic has zero/one/two/few/many/other forms) ---------- */
const NOUNS = {
  room: { en: ["room", "rooms"], ar: { one: "غرفة واحدة", two: "غرفتان", few: "{n} غرف", many: "{n} غرفة", other: "{n} غرفة" } },
  piece: { en: ["piece", "pieces"], ar: { one: "قطعة واحدة", two: "قطعتان", few: "{n} قطع", many: "{n} قطعة", other: "{n} قطعة" } },
  retailer: { en: ["retailer", "retailers"], ar: { one: "متجر واحد", two: "متجران", few: "{n} متاجر", many: "{n} متجرًا", other: "{n} متجر" } },
  door: { en: ["door", "doors"], ar: { one: "باب واحد", two: "بابان", few: "{n} أبواب", many: "{n} بابًا", other: "{n} باب" } },
  window: { en: ["window", "windows"], ar: { one: "نافذة واحدة", two: "نافذتان", few: "{n} نوافذ", many: "{n} نافذة", other: "{n} نافذة" } },
  home: { en: ["home", "homes"], ar: { one: "منزل واحد", two: "منزلان", few: "{n} منازل", many: "{n} منزلًا", other: "{n} منزل" } },
};
const arRules = new Intl.PluralRules("ar");
/** "3 rooms" / "3 غرف". */
export function count(n, noun) {
  const d = NOUNS[noun];
  if (!isAr) return `${n.toLocaleString("en-US")} ${n === 1 ? d.en[0] : d.en[1]}`;
  const form = arRules.select(n);
  return (d.ar[form] || d.ar.other).replace("{n}", n.toLocaleString("en-US"));
}

/* ---------- formatting ---------- */
export const num = (n) => Math.round(n).toLocaleString("en-US");
export const AED = (n) => (isAr ? `${num(n)} درهم` : `AED ${num(n)}`);
export const cm = (n) => (isAr ? `${n} سم` : `${n} cm`);
export const m2 = isAr ? "م²" : "m²";
export const fmtDate = (d, long = false) => new Date(d).toLocaleDateString(isAr ? "ar-AE-u-nu-latn" : "en-GB", { day: "numeric", month: long ? "long" : "short", year: "numeric" });

/* ---------- strings ---------- */
const S = {
  brand: ["Arcasa", "أركاسا"],
  // welcome and sign in
  lede: ["Furnish your home knowing every piece fits. Scan a room, try real furniture in it, and leave with a plan and a shopping list.", "أثّث منزلك وأنت واثق أن كل قطعة تناسبه. امسح الغرفة، وجرّب فيها أثاثًا حقيقيًا، واخرج بمخطط وقائمة مشتريات."],
  signIn: ["Sign in", "تسجيل الدخول"],
  createAccount: ["Create account", "إنشاء حساب"],
  yourName: ["Your name", "اسمك"],
  email: ["Email", "البريد الإلكتروني"],
  password: ["Password", "كلمة المرور"],
  passPh: ["At least 8 characters", "8 أحرف على الأقل"],
  tryGuest: ["Try it without an account", "جرّبه دون حساب"],
  offlineTry: ["You're offline. You can still try Arcasa without an account.", "أنت غير متصل. لا يزال بإمكانك تجربة أركاسا دون حساب."],
  serverDown: ["The Arcasa server isn't reachable from this address. Accounts need the site deployed on Netlify with its functions.", "خادم أركاسا غير متاح من هذا العنوان. تحتاج الحسابات إلى نشر الموقع على Netlify مع وظائفه."],
  switchLang: ["العربية", "English"],
  switchLangAria: ["Switch to Arabic", "التبديل إلى الإنجليزية"],
  language: ["Language", "اللغة"],
  sounds: ["Sounds and vibration", "الأصوات والاهتزاز"],
  // homes
  account: ["Account", "الحساب"],
  yourHomes: ["Your homes", "منازلك"],
  guestNote1: ["Homes are saved on this phone only.", "تُحفظ المنازل على هذا الهاتف فقط."],
  createAnAccount: ["Create an account", "أنشئ حسابًا"],
  guestNote2: [" to keep them on every device and share plans.", " لتبقى معك على كل أجهزتك وتشارك المخططات."],
  newHomeName: ["New home name", "اسم المنزل الجديد"],
  newHomePh: ["e.g. 2BR, Dubai Marina", "مثل: شقة بغرفتين، دبي مارينا"],
  newHomeLabel: ["Name a new home", "سمِّ منزلًا جديدًا"],
  newHome: ["New home", "منزل جديد"],
  or: ["or", "أو"],
  exploreSample: ["explore a furnished sample flat", "استكشف شقة نموذجية مفروشة"],
  sampleNote: ["Sample catalog: retailers and prices are placeholders.", "كتالوج تجريبي: أسماء المتاجر والأسعار للعرض فقط."],
  loadingApp: ["Loading your home", "جارٍ تجهيز منزلك"],
  loadingHomes: ["Loading your homes", "جارٍ تحميل منازلك"],
  offlineHomes: ["You're offline. Showing homes saved on this device.", "أنت غير متصل. نعرض المنازل المحفوظة على هذا الجهاز."],
  movedHomes: ["Moved {homes} from this device to your account.", "نُقل {homes} من هذا الجهاز إلى حسابك."],
  open: ["Open", "فتح"],
  openX: ["Open {name}", "فتح {name}"],
  del: ["Delete", "حذف"],
  tapAgainDelete: ["Tap again to delete", "اضغط مجددًا للحذف"],
  edited: ["edited {date}", "عُدّل في {date}"],
  shared: ["shared", "مُشارك"],
  needAttention: ["{pieces} need attention", "بحاجة إلى مراجعة: {pieces}"],
  needsAttention1: ["1 piece needs attention", "بحاجة إلى مراجعة: قطعة واحدة"],
  everythingFits: ["Everything fits", "كل شيء يناسب"],
  noFurnitureYet: ["No furniture yet", "لا يوجد أثاث بعد"],
  noHomesTitle: ["No homes yet", "لا توجد منازل بعد"],
  noHomesP: ["Name your home below to start, or explore the furnished sample flat to see how Arcasa works.", "سمِّ منزلك في الأسفل للبدء، أو استكشف الشقة النموذجية المفروشة لترى كيف يعمل أركاسا."],
  homeDeleted: ["Home deleted", "تم حذف المنزل"],
  nameFirst: ["Give the home a name first, for example “2BR, Dubai Marina”.", "سمِّ المنزل أولًا، مثل: «شقة بغرفتين، دبي مارينا»."],
  homeUnavailable: ["That home isn't available on this device.", "هذا المنزل غير متاح على هذا الجهاز."],
  untitled: ["Untitled home", "منزل بلا اسم"],
  // account
  close: ["Close", "إغلاق"],
  signedInAs: ["Signed in as {email}", "مسجّل الدخول باسم {email}"],
  guestWho: ["You're using Arcasa as a guest. Homes are saved on this phone only.", "أنت تستخدم أركاسا كضيف. تُحفظ المنازل على هذا الهاتف فقط."],
  signOut: ["Sign out", "تسجيل الخروج"],
  signInOrCreate: ["Sign in or create an account", "سجّل الدخول أو أنشئ حسابًا"],
  deleteNote: ["Deleting your account removes every saved home and share link for good.", "حذف حسابك يزيل كل المنازل المحفوظة وروابط المشاركة نهائيًا."],
  deleteAccount: ["Delete account", "حذف الحساب"],
  privacy: ["Privacy policy", "سياسة الخصوصية"],
  confirmDeleteAcct: ["Delete your Arcasa account? All your saved homes and share links will be removed for good. This cannot be undone.", "هل تريد حذف حسابك في أركاسا؟ ستُحذف جميع منازلك المحفوظة وروابط المشاركة نهائيًا، ولا يمكن التراجع عن ذلك."],
  enterPassConfirm: ["Enter your password to confirm.", "أدخل كلمة المرور للتأكيد."],
  acctDeleted: ["Your account has been deleted.", "تم حذف حسابك."],
  // editor chrome and saving
  backHomes: ["Back to homes", "العودة إلى المنازل"],
  homeNameLabel: ["Home name", "اسم المنزل"],
  homeNameArLabel: ["Home name in Arabic", "اسم المنزل بالعربية"],
  saved: ["Saved", "تم الحفظ"],
  savedDevice: ["Saved on this device", "محفوظ على هذا الجهاز"],
  saving: ["Saving…", "جارٍ الحفظ…"],
  offlineSaved: ["Offline, saved on this device", "غير متصل، محفوظ على هذا الجهاز"],
  signInToSave: ["Sign in to save", "سجّل الدخول للحفظ"],
  notSaved: ["Not saved", "لم يُحفظ"],
  sessionEndedSync: ["Your session ended. Sign in again and your changes will sync.", "انتهت جلستك. سجّل الدخول مجددًا وستتم مزامنة تغييراتك."],
  partnerOn: ["Partner mode on. Your studio name appears on the layout sheet.", "تم تفعيل وضع الشريك. سيظهر اسم الاستوديو على ورقة المخطط."],
  partnerOff: ["Partner mode off", "تم إيقاف وضع الشريك"],
  sections: ["Sections", "الأقسام"],
  tabRooms: ["Rooms", "الغرف"],
  tabPlan: ["Plan", "المخطط"],
  tabFurniture: ["Furniture", "الأثاث"],
  tabList: ["List", "القائمة"],
  // rooms
  scanARoom: ["Scan a room", "امسح غرفة"],
  enterSizes: ["Enter sizes", "أدخل يدويًا"],
  addFirstRoom: ["Add your first room", "أضف غرفتك الأولى"],
  addFirstRoomP: ["Scan it with your camera, or type in the measurements from a tape measure.", "امسحها بالكاميرا، أو اكتب مقاساتها من شريط القياس."],
  addFirstRoomShort: ["Scan it with your camera, or type in the measurements.", "امسحها بالكاميرا، أو اكتب مقاساتها."],
  tightN: ["{n} tight", "ضيقة: {n}"],
  emptyRoom: ["Empty room", "غرفة فارغة"],
  roomFallback: ["Room", "غرفة"],
  // plan
  view: ["View", "العرض"],
  planBtn: ["Plan", "مخطط"],
  threeD: ["3D", "3D"],
  planAria: ["Floor plan. Drag furniture to move it.", "مخطط الأرضية. اسحب الأثاث لتحريكه."],
  note3d: ["Drag furniture to move it. Drag empty space to turn the room, pinch to zoom.", "اسحب الأثاث لتحريكه. اسحب في مساحة فارغة لتدوير الغرفة، وباعد بإصبعين للتكبير."],
  hintDrag: ["Drag to move", "اسحب للتحريك"],
  hintRotate: ["rotate", "تدوير"],
  hintNudge: ["nudge 5 cm,", "تحريك 5 سم،"],
  hint25: ["25 cm", "25 سم"],
  hintDel: ["remove", "إزالة"],
  hintGrid: ["Dots are 50 cm apart", "النقاط تبعد 50 سم عن بعضها"],
  need3dNet: ["The 3D viewer needs an internet connection the first time.", "يحتاج العرض ثلاثي الأبعاد إلى اتصال بالإنترنت في المرة الأولى."],
  removedFromPlan: ["Removed from plan", "أُزيلت من المخطط"],
  // inspector
  doesntFit: ["Doesn't fit", "لا يناسب"],
  tightShort: ["Tight", "ضيق"],
  fitsClear: ["Clear of the walls and the door swing", "بعيدة عن الجدران ومسار فتح الباب"],
  atXY: ["at {x}, {y}", "عند {x}، {y}"],
  turned: ["turned", "مُدارة"],
  rotate: ["Rotate", "تدوير"],
  done: ["Done", "تم"],
  remove: ["Remove", "إزالة"],
  similarLess: ["Similar for less", "بدائل مشابهة بسعر أقل"],
  saveAmount: ["Save {amount}", "وفّر {amount}"],
  swap: ["Swap", "استبدال"],
  noCheaper: ["No cheaper match within 25 cm of this size in the catalog.", "لا يوجد في الكتالوج بديل أرخص بفارق 25 سم أو أقل عن هذا المقاس."],
  swapped: ["Swapped to {name}, saving {amount}", "تم الاستبدال بـ«{name}» ووفّرت {amount}"],
  matchPhoto: ["Match photo", "طابق صورة"],
  finishFromPhoto: ["Colour and texture from your photo.", "اللون والملمس من صورتك."],
  finishColourOnly: ["Colour from your photo.", "اللون من صورتك."],
  finishReset: ["Use the catalog colour", "استخدم لون الكتالوج"],
  finishResetDone: ["Back to the catalog colour", "تمت العودة إلى لون الكتالوج"],
  // match a photo
  fxTitle: ["Match a photo", "طابق صورة"],
  fxIntro: ["Use a photo of this piece, or a close-up of its fabric or wood. The 3D model takes on its colour and texture. Its size and fit stay the same.", "استخدم صورة لهذه القطعة، أو صورة قريبة لقماشها أو خشبها. يأخذ النموذج ثلاثي الأبعاد لونها وملمسها، ويبقى مقاسها وملاءمتها كما هما."],
  fxIntroRug: ["Use a photo of this rug from above. The 3D model takes on its pattern and colour. Its size and fit stay the same.", "استخدم صورة لهذه السجادة من الأعلى. يأخذ النموذج ثلاثي الأبعاد نقشتها ولونها، ويبقى مقاسها وملاءمتها كما هما."],
  fxTake: ["Take a photo", "التقط صورة"],
  fxChoose: ["Choose a photo", "اختر صورة"],
  fxChooseFile: ["Choose a photo file", "اختر ملف صورة"],
  fxDrop: ["Drop a photo here", "أفلت صورة هنا"],
  fxPasteHint: ["Or paste one: on a shop's website, right-click the product photo, choose Copy image, then press {keys} here.", "أو الصقها: في موقع المتجر، انقر بزر الفأرة الأيمن على صورة المنتج واختر نسخ الصورة، ثم اضغط {keys} هنا."],
  fxReading: ["Reading the photo…", "جارٍ قراءة الصورة…"],
  fxNotImage: ["Arcasa can't read that file. Use a JPEG or PNG photo.", "لا يستطيع أركاسا قراءة هذا الملف. استخدم صورة JPEG أو PNG."],
  fxLinkBlocked: ["That website doesn't let other sites use its images. Right-click the image, choose Copy image, then paste it here.", "هذا الموقع لا يسمح للمواقع الأخرى باستخدام صوره. انقر بزر الفأرة الأيمن على الصورة واختر نسخ الصورة، ثم الصقها هنا."],
  fxHint: ["Drag the square over the fabric or wood, clear of shadows and the background.", "اسحب المربع فوق القماش أو الخشب، بعيدًا عن الظلال والخلفية."],
  fxHintRug: ["Fit the frame around the rug.", "اضبط الإطار حول السجادة."],
  fxBoxAria: ["Sample square. Move it with the arrow keys; plus and minus change its size.", "مربع العيّنة. حرّكه بمفاتيح الأسهم، وغيّر حجمه بمفتاحي الزائد والناقص."],
  fxBoxAriaRug: ["Rug frame. Move it with the arrow keys; plus and minus change its size.", "إطار السجادة. حرّكه بمفاتيح الأسهم، وغيّر حجمه بمفتاحي الزائد والناقص."],
  fxSize: ["Sample size", "حجم العيّنة"],
  fxSizeRug: ["Frame size", "حجم الإطار"],
  fxPreviewAria: ["{name} with this finish", "{name} بهذا المظهر"],
  fxColour: ["Colour", "اللون"],
  fxTexture: ["Texture", "الملمس"],
  fxPattern: ["Pattern", "النقشة"],
  fxUseTex: ["Use the texture too", "استخدم الملمس أيضًا"],
  fxUsePattern: ["Use the rug's pattern", "استخدم نقشة السجادة"],
  fxTooMany: ["This home already holds the most photo textures it can. This piece can take the colour only.", "يحتوي هذا المنزل على الحد الأقصى من ملمس الصور. يمكن لهذه القطعة أن تأخذ اللون فقط."],
  fxApply: ["Use this finish", "استخدم هذا المظهر"],
  fxAnother: ["Choose another photo", "اختر صورة أخرى"],
  fxPrivacy: ["Your photo stays on this device. Only the small sample and its colour are saved with your plan.", "تبقى صورتك على هذا الجهاز. تُحفظ مع مخططك العيّنة الصغيرة ولونها فقط."],
  fxApplied: ["{name} now has your photo's finish", "تم تطبيق مظهر صورتك على {name}"],
  tapToFix: ["Tap them on the plan to fix.", "اضغط عليها في المخطط لإصلاحها."],
  tapPiece: ["Tap a piece to move it, turn it, or find a cheaper match.", "اضغط على قطعة لتحريكها أو تدويرها أو إيجاد بديل أرخص."],
  emptyRoomAdd: ["Empty room. Add pieces from the Furniture tab.", "غرفة فارغة. أضف قطعًا من تبويب الأثاث."],
  removeRoom: ["Remove room", "إزالة الغرفة"],
  tapAgainRoom: ["Tap again to remove this room", "اضغط مجددًا لإزالة هذه الغرفة"],
  roomRemoved: ["Room removed", "تمت إزالة الغرفة"],
  // catalog
  furniture: ["Furniture", "الأثاث"],
  showingN: ["{n} pieces", "{n} قطعة"],
  statArea: ["Floor area", "المساحة"],
  statPieces: ["Pieces", "القطع"],
  statTotal: ["Total", "الإجمالي"],
  category: ["Category", "الفئة"],
  maxPrice: ["Maximum price", "أعلى سعر"],
  anyPrice: ["Any price", "أي سعر"],
  upTo: ["Up to {amount}", "حتى {amount}"],
  fitsOnly: ["Fits only", "المناسب فقط"],
  allStyles: ["All styles", "كل الأنماط"],
  allCategories: ["All categories", "كل الفئات"],
  checkingFit: ["Fit checked in {room}, {size}. Sample prices.", "الملاءمة محسوبة في {room}، {size}. أسعار تجريبية."],
  addRoomFirst: ["Add a room first, then Arcasa checks every piece against it.", "أضف غرفة أولًا، ثم يتحقق أركاسا من كل قطعة مقابلها."],
  fits: ["Fits", "يناسب"],
  tight: ["Tight fit", "ضيق"],
  big: ["Too big", "كبير جدًا"],
  placeIn: ["Place {name} in {room}", "ضع {name} في {room}"],
  aRoom: ["a room", "غرفة"],
  noMatch: ["Nothing matches these filters. Try another style, or turn off “Fits only”.", "لا شيء يطابق هذه التصفية. جرّب نمطًا آخر، أو أوقف «المناسب فقط»."],
  placedWarn: ["Placed. Drag it to a clear spot to fix the warning.", "تمت الإضافة. اسحبها إلى مكان خالٍ لإصلاح التنبيه."],
  placed: ["Placed {name}", "تمت إضافة {name}"],
  placedColour: ["Placed {name} in {colour}", "تمت إضافة {name} باللون {colour}"],
  colour: ["Colour", "اللون"],
  coloursFor: ["Colours for {name}", "ألوان {name}"],
  // list and sharing
  shoppingList: ["Shopping list", "قائمة المشتريات"],
  wholeHome: ["Whole home", "المنزل كاملًا"],
  noFurniturePlaced: ["No furniture placed yet. Pieces you place in any room collect here, grouped by retailer.", "لم تتم إضافة أثاث بعد. تتجمع هنا القطع التي تضعها في أي غرفة، مرتبة حسب المتجر."],
  commissionNote: ["Retailer links arrive with the real catalog. Commissions never change a fit result.", "روابط المتاجر تأتي مع الكتالوج الحقيقي. العمولات لا تغيّر نتيجة الملاءمة أبدًا."],
  shareExport: ["Share and export", "المشاركة والتصدير"],
  layoutSheet: ["Layout sheet", "ورقة المخطط"],
  copyList: ["Copy list", "نسخ القائمة"],
  partnerMode: ["Partner mode: put my studio's name on the layout sheet", "وضع الشريك: أضف اسم الاستوديو الخاص بي إلى ورقة المخطط"],
  shareNeedAcct: ["Create an account to share this plan with a view-only link.", "أنشئ حسابًا لمشاركة هذا المخطط برابط للعرض فقط."],
  createShare: ["Create share link", "إنشاء رابط مشاركة"],
  shareNote: ["Anyone with the link can view this plan. They can't edit it.", "يمكن لأي شخص لديه الرابط عرض هذا المخطط دون تعديله."],
  shareLink: ["Share link", "رابط المشاركة"],
  copy: ["Copy", "نسخ"],
  stopSharing: ["Stop sharing", "إيقاف المشاركة"],
  linkCopied: ["Link copied", "تم نسخ الرابط"],
  shareCreated: ["Share link created", "تم إنشاء رابط المشاركة"],
  sharingStopped: ["Sharing stopped. The old link no longer works.", "تم إيقاف المشاركة. الرابط القديم لم يعد يعمل."],
  listCopied: ["Shopping list copied", "تم نسخ قائمة المشتريات"],
  dataCopied: ["Plan data copied", "تم نسخ بيانات المخطط"],
  copyBlocked: ["Copying was blocked. Select the text and copy it yourself.", "تم منع النسخ. حدّد النص وانسخه بنفسك."],
  listTitle: ["{home} — shopping list", "{home} — قائمة المشتريات"],
  total: ["Total", "الإجمالي"],
  // layout sheet and share page
  back: ["Back", "رجوع"],
  print: ["Print or save PDF", "طباعة أو حفظ PDF"],
  copyShopping: ["Copy shopping list", "نسخ قائمة المشتريات"],
  copyData: ["Copy plan data", "نسخ بيانات المخطط"],
  preparedBy: ["Prepared by {name}", "أعدّه {name}"],
  yourStudio: ["Your studio", "الاستوديو الخاص بك"],
  layoutPlan: ["Home layout plan", "مخطط توزيع المنزل"],
  furnitureTotal: ["furniture total", "إجمالي الأثاث"],
  studioName: ["Studio name on this sheet", "اسم الاستوديو على هذه الورقة"],
  studioPh: ["e.g. Studio Rimal Interiors", "مثل: استوديو رمال للتصميم الداخلي"],
  noRoomsYet: ["This home has no rooms yet.", "لا توجد غرف في هذا المنزل بعد."],
  thPiece: ["Piece", "القطعة"],
  thSize: ["Size", "المقاس"],
  unitCm: ["cm", "سم"],
  thAED: ["AED", "درهم"],
  noFurnitureShort: ["No furniture placed", "لم يُوضع أثاث"],
  roomTotal: ["Room total", "إجمالي الغرفة"],
  sheetFoot: ["Measurements rounded to 5 cm. Check door and window openings before ordering made-to-measure items. Prices are sample data.", "المقاسات مقرّبة إلى أقرب 5 سم. تحقّق من فتحات الأبواب والنوافذ قبل طلب قطع مفصّلة حسب المقاس. الأسعار بيانات تجريبية."],
  madeWith: [" Made with Arcasa.", " صُنع باستخدام أركاسا."],
  planOwn: ["Plan your own home", "خطّط لمنزلك"],
  sharedView: ["Shared plan · view only", "مخطط مُشارك · للعرض فقط"],
  loadingShared: ["Loading the shared plan", "جارٍ تحميل المخطط المُشارك"],
  planUnavailable: ["This plan isn't available", "هذا المخطط غير متاح"],
  // add room
  addRoom: ["Add a room", "إضافة غرفة"],
  scanWithCamera: ["Scan with camera", "المسح بالكاميرا"],
  measureNote: ["Measure wall to wall at floor level. A laser measure or a tape both work.", "قِس من الجدار إلى الجدار عند مستوى الأرضية. يصلح متر الليزر أو شريط القياس."],
  roomName: ["Room name", "اسم الغرفة"],
  roomType: ["Room type", "نوع الغرفة"],
  widthCm: ["Width (cm)", "العرض (سم)"],
  depthCm: ["Depth (cm)", "العمق (سم)"],
  doorWall: ["Door on wall", "الباب على الجدار"],
  doorWidth: ["Door width (cm)", "عرض الباب (سم)"],
  doorOff: ["Door distance from the left or top corner (cm)", "بُعد الباب عن الزاوية اليسرى أو العليا (سم)"],
  winWall: ["Window on wall", "النافذة على الجدار"],
  noWindow: ["No window", "بلا نافذة"],
  winWidth: ["Window width (cm)", "عرض النافذة (سم)"],
  wallBottom: ["Bottom", "السفلي"],
  wallTop: ["Top", "العلوي"],
  wallLeft: ["Left", "الأيسر"],
  wallRight: ["Right", "الأيمن"],
  defaultRoom: ["Bedroom", "غرفة النوم"],
  addRoomBtn: ["Add room", "إضافة الغرفة"],
  lidarP1: ["Hold your phone upright and turn slowly around the room. Arcasa traces walls, doors, windows and furniture, then builds the room for you.", "أمسك هاتفك بشكل عمودي ودُر ببطء حول الغرفة. يتتبّع أركاسا الجدران والأبواب والنوافذ والأثاث، ثم يبني الغرفة لك."],
  lidarP2: ["In the browser this is a demo that scans a virtual room over your camera.", "في المتصفح، هذا عرض تجريبي يمسح غرفة افتراضية فوق صورة الكاميرا."],
  openScanner: ["Open camera scanner", "افتح ماسح الكاميرا"],
  errWD: ["Width and depth must be between 100 and 2000 cm.", "يجب أن يكون العرض والعمق بين 100 و2000 سم."],
  errDoorW: ["Door width must be between 40 and 400 cm.", "يجب أن يكون عرض الباب بين 40 و400 سم."],
  errDoorFit: ["The door does not fit on that wall. The wall is {len} cm, so the distance can be at most {max} cm.", "الباب لا يتسع على هذا الجدار. طول الجدار {len} سم، لذا يمكن أن تكون المسافة {max} سم كحد أقصى."],
  errWin: ["The window must be between 40 and {len} cm wide on that wall.", "يجب أن يكون عرض النافذة بين 40 و{len} سم على هذا الجدار."],
  // scan complete moment
  settingUp: ["Setting up your room", "جارٍ تجهيز غرفتك"],
  settingUpRoom: ["Setting up your {room}", "جارٍ تجهيز {room}"],
  placing: ["placing {pieces}", "وضع {pieces}"],
  roomAdded3d: ["{room} added. Drag furniture in 3D to rearrange it.", "تمت إضافة {room}. اسحب الأثاث في العرض ثلاثي الأبعاد لإعادة ترتيبه."],
  roomAddedFurn: ["{room} added. Add furniture from the Furniture tab.", "تمت إضافة {room}. أضف الأثاث من تبويب الأثاث."],
  // fit-check messages (from geometry.js codes)
  issueGone: ["This item is no longer in the catalog", "هذه القطعة لم تعد في الكتالوج"],
  issueWall: ["Sticks out past a wall", "تتجاوز أحد الجدران"],
  issueOverlap: ["Overlaps {name}", "تتداخل مع {name}"],
  issueDoor: ["Blocks the door swing", "تعيق مسار فتح الباب"],
  // network
  offlineErr: ["You're offline. Your changes are kept on this device and will sync later.", "أنت غير متصل. تغييراتك محفوظة على هذا الجهاز وستتم مزامنتها لاحقًا."],
  serverAnswered: ["The server answered {status}.", "ردّ الخادم بالرمز {status}."],
  // scanner
  scNeedNet: ["The scanner needs an internet connection the first time it opens.", "يحتاج الماسح إلى اتصال بالإنترنت عند فتحه أول مرة."],
  scAria: ["Room scanner", "ماسح الغرف"],
  scCancel: ["Cancel", "إلغاء"],
  scHideCam: ["Hide camera", "إخفاء الكاميرا"],
  scShowCam: ["Show camera", "إظهار الكاميرا"],
  scFinish: ["Finish scan", "إنهاء المسح"],
  scIntro1: ["Hold your phone upright and turn slowly around the room. Arcasa traces the walls, doors, windows and furniture as you go.", "أمسك هاتفك بشكل عمودي ودُر ببطء حول الغرفة. يتتبّع أركاسا الجدران والأبواب والنوافذ والأثاث أثناء حركتك."],
  scIntro2: ["Browsers can't read the iPhone's LiDAR sensor, so this demo scans a virtual room shown over your camera. Your phone's motion moves the view. Real rooms arrive with the iOS app.", "لا تستطيع المتصفحات قراءة مستشعر LiDAR في iPhone، لذا يمسح هذا العرض التجريبي غرفة افتراضية تظهر فوق صورة الكاميرا. حركة هاتفك تحرّك المشهد. مسح الغرف الحقيقية سيأتي مع تطبيق iOS."],
  scChoose: ["Choose a sandbox room", "اختر غرفة تجريبية"],
  scOpenStart: ["Open camera and start", "افتح الكاميرا وابدأ"],
  scNoCam: ["Start without camera", "ابدأ دون كاميرا"],
  scManual: ["Enter measurements by hand instead", "أدخل المقاسات يدويًا بدلًا من ذلك"],
  scDoor: ["Door {w} cm", "باب {w} سم"],
  scWindow: ["Window {w} cm", "نافذة {w} سم"],
  scCaptured90: ["Room captured. Tap Finish scan.", "تم التقاط الغرفة. اضغط «إنهاء المسح»."],
  scTurnSlowly: ["Turn slowly to trace the walls.", "استدر ببطء لتتبّع الجدران."],
  scDragLook: ["Drag to look around the room.", "اسحب للنظر حول الغرفة."],
  scTiltDown: ["Tilt down to scan the floor.", "أمِل الهاتف إلى الأسفل لمسح الأرضية."],
  scNearly: ["Nearly there. Sweep any gaps, then tap Finish scan.", "اقتربت. امسح أي فجوات، ثم اضغط «إنهاء المسح»."],
  scWallDoor: ["the wall with the door", "الجدار الذي فيه الباب"],
  scWallWindow: ["the window wall", "جدار النافذة"],
  scWallPlain: ["the plain wall", "الجدار الخالي"],
  scKeepGoing: ["Keep going, scanning {wall}.", "تابع، جارٍ مسح {wall}."],
  scTurnRight: ["Turn right to scan {wall}.", "استدر يمينًا لمسح {wall}."],
  scTurnLeft: ["Turn left to scan {wall}.", "استدر يسارًا لمسح {wall}."],
  scPct: ["{n}% scanned", "تم مسح {n}%"],
  scFound: ["Walls {walls}/4 · Openings {openings} · Pieces {items}", "الجدران {walls}/4 · الفتحات {openings} · القطع {items}"],
  scMore: ["Scan {n}% more to finish", "امسح {n}% إضافية للإنهاء"],
  scMotionTouch: ["Motion sensors aren't available, so drag with your finger to look around.", "مستشعرات الحركة غير متاحة، لذا اسحب بإصبعك للنظر حولك."],
  scMotionMouse: ["Drag with the mouse, or use the arrow keys, to look around.", "اسحب بالفأرة أو استخدم مفاتيح الأسهم للنظر حولك."],
  scCamNA: ["The camera isn't available, so the scan runs on the sandbox room only.", "الكاميرا غير متاحة، لذا يعمل المسح على الغرفة التجريبية فقط."],
  scCaptured: ["Room captured", "تم التقاط الغرفة"],
  scComplete: ["Scan complete · {n}% of the room covered", "اكتمل المسح · تمت تغطية {n}% من الغرفة"],
  scWidth: ["Width", "العرض"],
  scDepth: ["Depth", "العمق"],
  scCeiling: ["Ceiling", "السقف"],
  scFloorArea: ["Floor area", "مساحة الأرضية"],
  scDoors: ["Doors", "الأبواب"],
  scWindows: ["Windows", "النوافذ"],
  scMissed: ["Openings not scanned: {n}. You can scan again, or add them later.", "فتحات لم تُمسح: {n}. يمكنك المسح مجددًا أو إضافتها لاحقًا."],
  scFurnFound: ["Furniture found", "الأثاث المكتشف"],
  scKeep: ["Add this furniture to the plan", "أضف هذا الأثاث إلى المخطط"],
  scNoFurn: ["No furniture was scanned.", "لم يُمسح أي أثاث."],
  scAgain: ["Scan again", "امسح مجددًا"],
  // furniture shapes and your own pieces
  shapeBox: ["Box", "مستطيل"],
  shapeRound: ["Round", "دائري"],
  shapeOval: ["Oval", "بيضاوي"],
  shapeL: ["L-shape", "على شكل L"],
  allShapes: ["All shapes", "كل الأشكال"],
  shapeAll: ["All", "الكل"],
  diaCm: ["Diameter (cm)", "القطر (سم)"],
  sizeRound: ["Ø {d} cm · {h} cm high", "قطر {d} سم · ارتفاع {h} سم"],
  roomSettings: ["Room settings", "إعدادات الغرفة"],
  shapeFilter: ["Shape", "الشكل"],
  flip: ["Flip", "اعكس"],
  flipAria: ["Flip it so the corner is on the other side", "اعكسها ليصبح الركن في الجهة الأخرى"],
  ownTitle: ["Add your own piece", "أضف قطعتك الخاصة"],
  ownEditTitle: ["Change your piece", "عدّل قطعتك"],
  ownLead: ["A piece you already have, or one that isn't in the catalog. Arcasa checks it fits, and keeps it off the shopping list.", "قطعة لديك بالفعل، أو قطعة غير موجودة في الكتالوج. يتحقق أركاسا من أنها تناسب الغرفة، ولا يضيفها إلى قائمة التسوق."],
  notInCatalog: ["Not in the catalog?", "ليست في الكتالوج؟"],
  ownName: ["Name", "الاسم"],
  ownNamePh: ["e.g. My bookshelf", "مثال: مكتبتي"],
  ownShape: ["Shape", "الشكل"],
  heightCm: ["Height (cm)", "الارتفاع (سم)"],
  seatCm: ["Depth of each side (cm)", "عمق كل جانب (سم)"],
  ownPlace: ["Place it in {room}", "ضعها في {room}"],
  ownSave: ["Save changes", "احفظ التغييرات"],
  ownErrName: ["Give the piece a name.", "أعطِ القطعة اسمًا."],
  ownErrSize: ["Width and depth go from 10 to 600 cm, and height from 1 to 300 cm.", "العرض والعمق من 10 إلى 600 سم، والارتفاع من 1 إلى 300 سم."],
  ownErrSeat: ["Each side must be at least 20 cm deep and 10 cm less than the width and the depth.", "يجب أن يكون عمق كل جانب 20 سم على الأقل، وأقل من العرض والعمق بمقدار 10 سم."],
  ownPlaced: ["{name} placed. It stays off the shopping list.", "تمت إضافة {name}. لن تُضاف إلى قائمة التسوق."],
  ownSaved: ["{name} updated.", "تم تحديث {name}."],
  ownPiece: ["Your own piece", "قطعتك الخاصة"],
  ownChange: ["Change size", "غيّر المقاس"],
  ownListTitle: ["Pieces you already have", "قطع لديك بالفعل"],
  ownListNote: ["Not counted in the total.", "غير محسوبة في الإجمالي."],
  roomLabel: ["Room", "الغرفة"],
  openList: ["Open the shopping list", "افتح قائمة التسوق"],
  addRoomTile: ["Add a room", "أضف غرفة"],
  newHomeTile: ["Start a new home", "ابدأ منزلًا جديدًا"],
  freeFloor: ["{area} free", "{area} متاحة"],
  badN: ["{n} don't fit", "لا تناسب: {n}"],
  styleLabel: ["Style", "النمط"],
  moreFilters: ["More filters", "فلاتر إضافية"],
  nameArSheet: ["Name in Arabic, for the layout sheet", "الاسم بالعربية لورقة المخطط"],
  roomsToScale: ["Rooms, drawn to one scale", "الغرف مرسومة بمقياس واحد"],
  roomAt: ["{room}, {size}", "{room}، {size}"],
  thRoom: ["Room", "الغرفة"],
  editRooms: ["Room types and removal", "أنواع الغرف وإزالتها"],
  roomTypeOf: ["Room type, {room}", "نوع الغرفة، {room}"],
  removeRoomN: ["Remove {room}", "إزالة {room}"],
  dimW: ["520 cm", "520 سم"],
  dimD: ["410 cm", "410 سم"],
  cheaperN: ["{n} similar for less", "بدائل أرخص: {n}"],
};

/** Translate a key, filling {placeholders} from vars. Unknown keys return the key, so gaps are visible. */
export function t(key, vars = {}) {
  const pair = S[key];
  let s = pair ? pair[isAr ? 1 : 0] : key;
  for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/* ---------- catalog ---------- */
const STYLE_AR = { modern: "عصري", minimalist: "بسيط", scandinavian: "إسكندنافي", arabic: "عربي / مجلس", industrial: "صناعي" };
const CAT_AR = {
  sofa: "كنب", chair: "كراسي", table: "طاولات قهوة", sidetable: "طاولات جانبية", dining: "طاولات طعام", bed: "أسرّة",
  nightstand: "طاولات بجانب السرير", storage: "تخزين", desk: "مكاتب", tv: "وحدات تلفزيون", rug: "سجاد", outdoor: "أثاث الشرفة",
};
const RETAILER_AR = { "Dunes Living": "دونز ليفينغ", "Palm & Oak": "بالم آند أوك", "Saffron Home": "سافرون هوم", "Majlis House": "مجلس هاوس" };
const NAME_AR = {
  s1: "كنبة ساحل بثلاثة مقاعد", s2: "كنبة نور بثلاثة مقاعد", s3: "كنبة لينا بمقعدين", s4: "كنبة كورنيش الزاوية",
  s5: "طقم جلسة مجلس أرضية", s6: "كنبة حتّا بثلاثة مقاعد",
  a1: "كرسي استرخاء من الراتان", a2: "كرسي مخملي", a3: "كرسي منحوت بذراعين", a4: "كرسي بوكليه دائري",
  c1: "طاولة قهوة مستديرة من البلوط", c2: "طاولة قهوة رخامية", c3: "طاولة صينية نحاسية", c4: "طاولة قهوة بإطار فولاذي", c5: "طاولة قهوة من الترافرتين",
  d1: "طقم طعام لأربعة أشخاص", d2: "طقم طعام لستة أشخاص", d3: "طقم طعام مستدير", d4: "طقم طعام بيضاوي لستة أشخاص",
  s7: "كنبة برشا على شكل L", c6: "طاولة قهوة بيضاوية من الترافرتين",
  b1: "سرير كوين، 160 × 200", b2: "سرير كينغ، 180 × 200", b3: "سرير كوين منجّد", b4: "سرير كوين منخفض",
  w1: "خزانة ملابس ببابين", w2: "خزانة ملابس بثلاثة أبواب", w3: "بوفيه من البلوط", w4: "خزانة منحوتة", w5: "رفوف معدنية",
  k1: "مكتب عمل", k2: "مكتب ورشة", k3: "كرسي مكتب",
  t1: "وحدة تلفزيون منخفضة", t2: "وحدة تلفزيون فولاذية",
  r1: "سجادة جوت، 200 × 300", r2: "سجادة كليم، 160 × 230",
  n1: "طاولة سرير من البلوط", n2: "طاولة سرير مضلّعة", n3: "خزانة سرير بمقابض نحاسية",
  w6: "خزانة بستة أدراج", w7: "خزانة أحذية بثلاثة أبواب قلّابة", w8: "مكتبة طويلة",
  e1: "طاولة جانبية مستديرة", e2: "طاولة جانبية نحاسية بشكل طبلة", e3: "طاولة كونسول ضيقة",
  o1: "طقم جلسة شرفة (طاولة وكرسيان)", o2: "كرسي استرخاء من خشب التيك", o3: "جلسة مجلس خارجية على شكل زاوية",
};
export const pName = (p) => (isAr && NAME_AR[p.id]) || p.name;
export const styleName = (k, en) => (isAr && STYLE_AR[k]) || en;
export const catName = (k, en) => (isAr && CAT_AR[k]) || en;
const COLOUR_AR = {
  "Stone grey": "رمادي حجري", "Ink blue": "أزرق حبري", Sand: "رملي", Oat: "شوفاني", Sage: "أخضر مريمية", Clay: "طيني",
  Teal: "أزرق مخضرّ", Mustard: "خردلي", Blush: "وردي فاتح", Slate: "رمادي أردوازي", Mink: "بني رمادي", Ivory: "عاجي",
  Natural: "طبيعي", Bleached: "فاتح", Charcoal: "فحمي", Oak: "بلوطي", Walnut: "جوزي",
};
/** A catalog colour's name ("Sage"), in the current language. */
export const colourName = (name) => (isAr && COLOUR_AR[name]) || name;
const ROOMTYPE_AR = { living: "غرفة المعيشة", bedroom: "غرفة النوم", dining: "غرفة الطعام", kids: "غرفة الأطفال", study: "المكتب", majlis: "المجلس", balcony: "الشرفة", other: "أخرى" };
export const roomTypeName = (k, en) => (isAr && ROOMTYPE_AR[k]) || en;
export const retailer = (r) => (isAr && RETAILER_AR[r]) || r;

/** Fit-check messages carry a code (see geometry.js); show them in the current language. */
export function issueText(i, CAT) {
  if (!isAr) return i.msg;
  if (i.code === "overlap") return t("issueOverlap", { name: CAT[i.with] ? pName(CAT[i.with]) : i.withName || "" });
  return t({ gone: "issueGone", wall: "issueWall", door: "issueDoor" }[i.code] || "", {}) || i.msg;
}

/* ---------- server messages people can see ---------- */
const SERVER_AR = {
  "That request is too large.": "هذا الطلب كبير جدًا.",
  "Your session has ended. Sign in again.": "انتهت جلستك. سجّل الدخول مجددًا.",
  "That home was not found. It may have been deleted.": "لم يُعثر على هذا المنزل. ربما تم حذفه.",
  "An account with this email already exists. Sign in instead.": "يوجد حساب بهذا البريد الإلكتروني بالفعل. سجّل الدخول بدلًا من ذلك.",
  "That email and password do not match.": "البريد الإلكتروني وكلمة المرور غير متطابقين.",
  "That password is not right. Enter your current password to delete your account.": "كلمة المرور غير صحيحة. أدخل كلمة مرورك الحالية لحذف حسابك.",
  "You can keep up to 50 homes. Delete one to add another.": "يمكنك الاحتفاظ بما يصل إلى 50 منزلًا. احذف منزلًا لإضافة آخر.",
  "This home was changed on another device. Showing the latest version.": "تم تغيير هذا المنزل على جهاز آخر. نعرض أحدث نسخة.",
  "This share link is no longer active. Ask for a new one.": "رابط المشاركة هذا لم يعد فعالًا. اطلب رابطًا جديدًا.",
  "Enter a valid email address.": "أدخل بريدًا إلكترونيًا صحيحًا.",
  "Use a password of at least 8 characters.": "استخدم كلمة مرور من 8 أحرف على الأقل.",
  "That password is too long.": "كلمة المرور هذه طويلة جدًا.",
  "Enter your password.": "أدخل كلمة المرور.",
  "Send email and password.": "أدخل البريد الإلكتروني وكلمة المرور.",
  "Something went wrong on the server. Try again in a moment.": "حدث خطأ في الخادم. حاول مجددًا بعد قليل.",
  "Home name is required.": "اسم المنزل مطلوب.",
  "A room type is not valid.": "نوع الغرفة غير صالح.",
  "A photo finish is not valid. Match the photo again.": "مظهر الصورة غير صالح. طابق الصورة مجددًا.",
  "A home can keep up to 24 photo textures. Set a piece back to its catalog colour to add another.": "يمكن للمنزل أن يحتفظ بما يصل إلى 24 ملمسًا من الصور. أعد قطعة إلى لون الكتالوج لإضافة ملمس آخر.",
};
export const serverMsg = (m) => (isAr && m && SERVER_AR[m]) || m;

/* ---------- static markup ----------
   data-i18n="key" sets text; data-i18n-attr="placeholder:key, aria-label:key" sets attributes. */
export function applyStatic(root = document) {
  document.documentElement.lang = lang;
  document.documentElement.dir = isAr ? "rtl" : "ltr";
  if (!isAr) return;
  root.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll("[data-i18n-attr]").forEach((el) => {
    for (const pair of el.dataset.i18nAttr.split(",")) { const [attr, key] = pair.split(":").map((s) => s.trim()); el.setAttribute(attr, t(key)); }
  });
}
