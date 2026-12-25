import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.BOSLA_ALLOW_DEMO_SEED_UNSAFE !== 'true'
  ) {
    throw new Error(
      '[BOSLA] Refusing to run demo seed (seed.ts) in NODE_ENV=production. Use npm run db:seed:prod (seed-production.ts) instead.',
    );
  }
  console.log('Seeding BOSLA Academy database...');

  const defaultAdminPassword = await argon2.hash('BoslaAdmin#2026', {
    type: argon2.argon2id,
  });
  const defaultInstructorPassword = await argon2.hash('BoslaInstructor#2026', {
    type: argon2.argon2id,
  });
  const defaultStudentPassword = await argon2.hash('BoslaStudent#2026', {
    type: argon2.argon2id,
  });

  // 1. Principal Users (ADMIN, INSTRUCTOR, STUDENT)
  const admin = await prisma.user.upsert({
    where: { phoneE164: '+201000000001' },
    update: {},
    create: {
      fullName: 'إدارة أكاديمية بوصلة',
      email: 'admin@boslaagri.com',
      phoneE164: '+201000000001',
      passwordHash: defaultAdminPassword,
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      authProvider: 'PHONE_PASSWORD',
      headlineAr: 'الإدارة التنفيذية لأكاديمية بوصلة',
      termsAcceptedAt: new Date(),
      privacyAcceptedAt: new Date(),
    },
  });

  const instructorsSeed = [
    {
      phoneE164: '+201000000101',
      email: 'elhosseiny@boslaagri.com',
      fullName: 'د/ الحسيني داود',
      headlineAr: 'خبير إدارة مزارع الدواجن',
      headlineEn: 'Poultry Farm Operations Expert',
      bioAr: 'أكثر من ١٥ عامًا من الخبرة العملية في إدارة وتطوير مشروعات ومزارع الدواجن الحديثة في مصر والشرق الأوسط.',
      bioEn: 'Over 15 years of hands-on experience managing and scaling commercial poultry farms across Egypt and the Middle East.',
      avatarUrl: '/images/brand/instructor-1.webp',
    },
    {
      phoneE164: '+201000000102',
      email: 'sayed.serag@boslaagri.com',
      fullName: 'د/ سيد سراج',
      headlineAr: 'استشاري تغذية الدواجن وصياغة العلائق',
      headlineEn: 'Poultry Nutrition & Feed Formulation Consultant',
      bioAr: 'متخصص في تركيب العلائق الاقتصادية وتعظيم معامل التحويل الغذائي لمزارع التسمين والبياض.',
      bioEn: 'Specialist in cost-effective diet formulation and optimizing FCR across broiler and layer flocks.',
      avatarUrl: '/images/brand/instructor-2.webp',
    },
    {
      phoneE164: '+201000000103',
      email: 'atef.sherif@boslaagri.com',
      fullName: 'د/ عاطف شريف',
      headlineAr: 'خبير الأمان الحيوي ومكافحة الأوبئة',
      headlineEn: 'Biosecurity & Epidemic Control Specialist',
      bioAr: 'خبير تطبيق أنظمة الأمان الحيوي الصارمة والوقاية الوبائية لحماية القطعان التجارية.',
      bioEn: 'Expert in strict farm biosecurity auditing and disease prevention protocols.',
      avatarUrl: '/images/brand/instructor-3.webp',
    },
    {
      phoneE164: '+201000000104',
      email: 'yassin.eldeeb@boslaagri.com',
      fullName: 'م/ محمد ياسين الديب',
      headlineAr: 'خبير التسويق البيطري وإدارة المبيعات',
      headlineEn: 'Veterinary Marketing & Sales Director',
      bioAr: 'قيادي في شركات الأدوية والأعلاف البيطرية، متخصص في بناء فرق المبيعات والتسويق الميداني.',
      bioEn: 'Agribusiness commercial leader specializing in veterinary sales force enablement and field marketing.',
      avatarUrl: '/images/brand/instructor-4.webp',
    },
    {
      phoneE164: '+201000000105',
      email: 'mohy.nawara@boslaagri.com',
      fullName: 'د/ محي نوارة',
      headlineAr: 'استشاري أمراض الدواجن والتحصين',
      headlineEn: 'Avian Pathology & Vaccination Consultant',
      bioAr: 'خبير التشخيص الحقلي وبرامج المناعة والتحصينات في قطعان الدواجن.',
      bioEn: 'Specialist in field necropsy diagnostics and flock immunization programs.',
      avatarUrl: '/images/brand/instructor-5.webp',
    },
    {
      phoneE164: '+201000000106',
      email: 'turki.saraqbi@boslaagri.com',
      fullName: 'د/ تركي سراقبي',
      headlineAr: 'خبير الإنتاج الداجني والتحكم البيئي',
      headlineEn: 'Poultry Production & House Environment Expert',
      bioAr: 'متخصص في التهوية المغلقة والتحكم البيئي في عنابر التسمين والأمهات.',
      bioEn: 'Expert in closed-house tunnel ventilation and environmental telemetry.',
      avatarUrl: '/images/brand/instructor-6.webp',
    },
    {
      phoneE164: '+201000000107',
      email: 'ahmed.elsharaky@boslaagri.com',
      fullName: 'م/ أحمد الشراكي',
      headlineAr: 'مدير تشغيل ومشروعات زراعية',
      headlineEn: 'Agribusiness Operations & Projects Manager',
      bioAr: 'متخصص في إدارة سلاسل الإمداد والتشغيل المالي لمزارع ومصانع الإنتاج الحيواني.',
      bioEn: 'Focused on supply-chain coordination and P&L operations in livestock enterprises.',
      avatarUrl: '/images/brand/instructor-7.webp',
    },
    {
      phoneE164: '+201000000108',
      email: 'ahmed.elshimy@boslaagri.com',
      fullName: 'د/ أحمد الشيمي',
      headlineAr: 'خبير الطب البيطري التطبيقي',
      headlineEn: 'Applied Veterinary Practice Advisor',
      bioAr: 'مدرب متخصص في تأهيل طلاب وخريجي الطب البيطري لسوق العمل العملي.',
      bioEn: 'Dedicated to mentoring veterinary undergraduates and fresh graduates for field careers.',
      avatarUrl: '/images/brand/instructor-8.webp',
    },
  ];

  const instructors = [];
  for (const item of instructorsSeed) {
    const inst = await prisma.user.upsert({
      where: { phoneE164: item.phoneE164 },
      update: {
        fullName: item.fullName,
        headlineAr: item.headlineAr,
        headlineEn: item.headlineEn,
        bioAr: item.bioAr,
        bioEn: item.bioEn,
        avatarUrl: item.avatarUrl,
      },
      create: {
        ...item,
        passwordHash: defaultInstructorPassword,
        role: 'INSTRUCTOR',
        status: 'ACTIVE',
        authProvider: 'PHONE_PASSWORD',
        termsAcceptedAt: new Date(),
        privacyAcceptedAt: new Date(),
      },
    });
    instructors.push(inst);
  }

  const demoStudent = await prisma.user.upsert({
    where: { phoneE164: '+201000000201' },
    update: {},
    create: {
      fullName: 'أحمد محمد علي',
      email: 'student@boslaagri.com',
      phoneE164: '+201000000201',
      passwordHash: defaultStudentPassword,
      role: 'STUDENT',
      status: 'ACTIVE',
      authProvider: 'PHONE_PASSWORD',
      headlineAr: 'طالب بكلية الطب البيطري',
      termsAcceptedAt: new Date(),
      privacyAcceptedAt: new Date(),
    },
  });

  // 2. Categories (from client's 9 tracks)
  const categoriesData = [
    {
      slug: 'poultry',
      nameAr: 'الدواجن',
      nameEn: 'Poultry Production',
      descriptionAr: 'كورسات إدارة مزارع الدواجن وتغذيتها والتحكم البيئي من الأساسيات إلى الاحتراف.',
      descriptionEn: 'Applied courses on poultry farm management, nutrition, and house climate control.',
      thumbnailUrl: '/images/brand/track-poultry.webp',
      isAvailable: true,
      sortOrder: 1,
    },
    {
      slug: 'veterinary',
      nameAr: 'الطب البيطري',
      nameEn: 'Veterinary Medicine',
      descriptionAr: 'الأمان الحيوي وتشخيص الأمراض والرعاية البيطرية العملية للطلاب والخريجين.',
      descriptionEn: 'Biosecurity, clinical diagnostics, and practical field care for students and vets.',
      thumbnailUrl: '/images/brand/track-vet.webp',
      isAvailable: true,
      sortOrder: 2,
    },
    {
      slug: 'marketing-sales',
      nameAr: 'التسويق والمبيعات',
      nameEn: 'Marketing & Sales',
      descriptionAr: 'تسويق المنتجات البيطرية واستراتيجيات المبيعات وبناء العلاقات في السوق المصري.',
      descriptionEn: 'Veterinary product positioning, consultative sales, and territory leadership.',
      thumbnailUrl: '/images/brand/track-mkt.webp',
      isAvailable: true,
      sortOrder: 3,
    },
    {
      slug: 'cattle',
      nameAr: 'إنتاج الماشية',
      nameEn: 'Livestock & Dairy',
      descriptionAr: 'إدارة مزارع الألبان والتسمين ورعاية المجترات.',
      descriptionEn: 'Dairy farm management, beef finishing, and ruminant herd care.',
      thumbnailUrl: '/images/brand/track-cattle.webp',
      isAvailable: false,
      sortOrder: 4,
    },
    {
      slug: 'aquaculture',
      nameAr: 'الاستزراع السمكي',
      nameEn: 'Aquaculture',
      descriptionAr: 'أنظمة الاستزراع السمكي وجودة المياه وصحة الأحياء المائية.',
      descriptionEn: 'Fish farming systems, water quality management, and aquatic health.',
      thumbnailUrl: '/images/brand/track-fish.webp',
      isAvailable: false,
      sortOrder: 5,
    },
    {
      slug: 'pets',
      nameAr: 'الحيوانات الأليفة',
      nameEn: 'Companion Animals & Equine',
      descriptionAr: 'طب وجراحة ورعاية الحيوانات الأليفة والخيول.',
      descriptionEn: 'Small animal medicine, surgery, and equine clinical care.',
      thumbnailUrl: '/images/brand/track-pets.webp',
      isAvailable: false,
      sortOrder: 6,
    },
    {
      slug: 'laboratory',
      nameAr: 'التحاليل المخبرية',
      nameEn: 'Laboratory Diagnostics',
      descriptionAr: 'التشخيص المخبري والميكروبيولوجيا وتحليل العينات البيطرية.',
      descriptionEn: 'Microbiology, serology, and veterinary sample lab analysis.',
      thumbnailUrl: '/images/brand/track-lab.webp',
      isAvailable: false,
      sortOrder: 7,
    },
    {
      slug: 'food-safety',
      nameAr: 'سلامة الغذاء والجودة',
      nameEn: 'Food Safety & Quality',
      descriptionAr: 'HACCP وأيزو 22000 وتفتيش اللحوم والألبان ومنتجات الأصل الحيواني.',
      descriptionEn: 'HACCP, ISO 22000, and inspection of meat, dairy, and animal-origin products.',
      thumbnailUrl: '/images/brand/track-food.webp',
      isAvailable: false,
      sortOrder: 8,
    },
    {
      slug: 'ai-agritech',
      nameAr: 'الذكاء الاصطناعي',
      nameEn: 'AI & AgriTech',
      descriptionAr: 'تطبيقات الذكاء الاصطناعي وتحليل البيانات في المزارع وشركات الأجريبيزنس.',
      descriptionEn: 'Data analytics and applied AI workflows in modern farms and agribusinesses.',
      thumbnailUrl: '/images/brand/track-ai.webp',
      isAvailable: false,
      sortOrder: 9,
    },
  ];

  const categoriesBySlug: Record<string, string> = {};
  for (const cat of categoriesData) {
    const saved = await prisma.category.upsert({
      where: { slug: cat.slug },
      update: cat,
      create: cat,
    });
    categoriesBySlug[cat.slug] = saved.id;
  }

  // 3. Quizzes & Flagship Courses (4 Published + 1 Draft)
  const bioQuiz = await prisma.quiz.upsert({
    where: { id: 'seed-quiz-biosecurity' },
    update: {},
    create: {
      id: 'seed-quiz-biosecurity',
      titleAr: 'اختبار أساسيات الأمان الحيوي',
      descriptionAr: 'اختبر استيعابك لبروتوكولات العزل والتطهير ومنع انتقال العدوى داخل المزارع.',
      passingScorePercent: 70,
      createdById: instructors[2].id,
      questions: {
        create: [
          {
            questionTextAr: 'ما هو الهدف الأساسي من تطبيق الأمان الحيوي الهيكلي في مزارع الدواجن؟',
            options: [
              { id: 'a', textAr: 'إنشاء حواجز مادية وتنظيمية تمنع دخول مسببات الأمراض إلى المزرعة' },
              { id: 'b', textAr: 'زيادة استهلاك المضادات الحيوية الوقائية فقط' },
              { id: 'c', textAr: 'إلغاء الحاجة إلى التطهير بين الدورات' },
            ],
            correctOptionId: 'a',
            explanationAr: 'الأمان الحيوي الهيكلي يركز على الموقع، الأسوار، غرف التغيير، ومنع الاختلاط.',
            points: 1,
            sortOrder: 1,
          },
          {
            questionTextAr: 'ما الإجراء الصحيح عند دخول سيارة علف إلى المزرعة؟',
            options: [
              { id: 'a', textAr: 'السماح بدخولها دون تطهير إذا كانت قادمة من مزرعة مجاورة' },
              { id: 'b', textAr: 'إبقاء التفريغ خارج السور أو المرور عبر حوض وبوابة تطهير معتمدة بتركيز صحيح' },
              { id: 'c', textAr: 'غسل الإطارات بالماء فقط بدون مطهر' },
            ],
            correctOptionId: 'b',
            explanationAr: 'مركبات الأعلاف من أخطر نواقل العدوى بين المزارع وتتطلب نقطة تفريغ خارجية أو تطهير كامل.',
            points: 1,
            sortOrder: 2,
          },
        ],
      },
    },
  });

  const farmQuiz = await prisma.quiz.upsert({
    where: { id: 'seed-quiz-farm-mgmt' },
    update: {},
    create: {
      id: 'seed-quiz-farm-mgmt',
      titleAr: 'اختبار مؤشرات الأداء في مزارع التسمين',
      descriptionAr: 'حساب معامل التحويل الغذائي FCR ومؤشر الكفاءة الأوروبي EPEF.',
      passingScorePercent: 70,
      createdById: instructors[0].id,
      questions: {
        create: [
          {
            questionTextAr: 'إذا استهلك القطيع 3200 كجم علف لإنتاج 2000 كجم وزن حي، فما هو معامل التحويل الغذائي FCR؟',
            options: [
              { id: 'a', textAr: '1.60' },
              { id: 'b', textAr: '0.625' },
              { id: 'c', textAr: '2.10' },
            ],
            correctOptionId: 'a',
            explanationAr: 'FCR = إجمالي العلف المستهلك ÷ إجمالي الوزن الحي = 3200 ÷ 2000 = 1.60.',
            points: 1,
            sortOrder: 1,
          },
        ],
      },
    },
  });

  const coursesSeed = [
    {
      slug: 'poultry-farm-management',
      instructorId: instructors[0].id,
      categoryId: categoriesBySlug['poultry'],
      isFree: false,
      difficulty: 'INTERMEDIATE' as const,
      featuredOrder: 1,
      titleAr: 'إدارة مزارع الدواجن الحديثة',
      titleEn: 'Modern Poultry Farm Management',
      subtitleAr: 'من تجهيز العنبر حتى التسويق وحساب الربحية',
      subtitleEn: 'From house preparation to harvest marketing and cycle profitability',
      descriptionAr:
        'مسار عملي شامل لإدارة مزارع التسمين والبياض في السوق المصري: تجهيز واستقبال الكتاكيت، إدارة التهوية والحرارة والرطوبة، متابعة الأوزان ومعدلات التحويل، وبناء تقارير التشغيل اليومية والمالية.',
      descriptionEn:
        'Comprehensive field curriculum covering broiler and layer farm operations: chick placement, minimum and tunnel ventilation, FCR/EPEF tracking, and cycle P&L reporting.',
      thumbnailUrl: '/images/brand/course-farm-management.webp',
      durationMinutes: 340,
      learningObjectives: [
        'إعداد خطة استقبال الكتاكيت خلال أول ٧ أيام باحترافية',
        'حساب وتحليل مؤشرات الأداء FCR و EPEF وتقليل الفاقد',
        'إدارة أنظمة التهوية الدنيا والانتقالية والنفقية صيفًا وشتاءً',
        'قراءة القوائم المالية التشغيلية للدورة واتخاذ قرارات البيع',
      ],
      requirements: ['اهتمام بالعمل في قطاع الدواجن أو دراسة الطب البيطري / الزراعة'],
      sections: [
        {
          titleAr: 'الوحدة الأولى: التجهيز والاستقبال',
          sortOrder: 1,
          lessons: [
            {
              stableKey: 'farm-intro',
              titleAr: 'مقدمة في الإدارة الحديثة لمزارع الدواجن',
              type: 'ARTICLE' as const,
              isFreePreview: true,
              durationSeconds: 420,
              sortOrder: 1,
              articleContentAr:
                'تبدأ إدارة المزرعة الناجحة قبل وصول الكتكوت بأسبوعين عبر التطهير القياسي، ضبط الفرشة، ومعايرة حساسات الحرارة والرطوبة والتهوية الدنيا. في هذه المنصة ستتدرج من أساسيات المزرعة حتى إعداد تقرير الإدارة المالية للدورة.',
            },
            {
              stableKey: 'farm-reception',
              titleAr: 'بروتوكول استقبال الكتكوت خلال أول ٧٢ ساعة',
              type: 'ARTICLE' as const,
              isFreePreview: false,
              durationSeconds: 780,
              sortOrder: 2,
              articleContentAr:
                'يشمل فحص حرارة الأرضية (٣٠-٣٢ مئوية)، اختبار امتلاء الحوصلة عند ٢٤ ساعة بنسبة تتجاوز ٩٥٪، وضبط شدة الإضاءة وتوزيع المعالف والسقايات.',
            },
            {
              stableKey: 'farm-kpi-quiz',
              titleAr: 'تقييم مؤشرات الأداء FCR',
              type: 'QUIZ' as const,
              isFreePreview: false,
              durationSeconds: 300,
              sortOrder: 3,
              quizId: farmQuiz.id,
            },
          ],
        },
      ],
    },
    {
      slug: 'poultry-feed-formulation',
      instructorId: instructors[1].id,
      categoryId: categoriesBySlug['poultry'],
      isFree: false,
      difficulty: 'ADVANCED' as const,
      featuredOrder: 2,
      titleAr: 'فن صياغة وتركيب العلائق للدواجن',
      titleEn: 'Applied Poultry Feed Formulation',
      subtitleAr: 'صياغة العلائق المثلى لأعلى إنتاجية وأقل تكلفة تغذية',
      subtitleEn: 'Precision least-cost diet formulation for maximum feed efficiency',
      descriptionAr:
        'تعلم الاحتياجات الغذائية حسب السلالة والعمر، تقييم جودة الخامات (الذرة، الصويا، الجلوتين، الإضافات)، واستخدام البرمجة الخطية لإنتاج علائق اقتصادية متوازنة.',
      descriptionEn:
        'Master breed-stage nutrient requirements, raw material quality evaluation, mycotoxin risk control, and linear diet formulation.',
      thumbnailUrl: '/images/brand/course-feed-formulation.webp',
      durationMinutes: 260,
      learningObjectives: [
        'حساب توازن الطاقة والأحماض الأمينية المهضومة',
        'تقييم جودة خامات الأعلاف وتفادي السموم الفطرية',
        'تصميم علائق البادي والنامي والناهي بأقل تكلفة للطن',
      ],
      requirements: ['معرفة مبدئية بمكونات الأعلاف أو إنتاج الدواجن'],
      sections: [
        {
          titleAr: 'الوحدة الأولى: أسس التغذية والخامات',
          sortOrder: 1,
          lessons: [
            {
              stableKey: 'feed-basics',
              titleAr: 'تقييم خامات الأعلاف والطاقة الممثلة',
              type: 'ARTICLE' as const,
              isFreePreview: true,
              durationSeconds: 540,
              sortOrder: 1,
              articleContentAr:
                'تمثل التغذية نحو ٧٠٪ من تكلفة الإنتاج الداجني. يتناول هذا الدرس طرق التحليل الكيميائي لخامات الذرة وكسب الصويا وضبط نسبة البروتين والطاقة.',
            },
          ],
        },
      ],
    },
    {
      slug: 'biosecurity-fundamentals',
      instructorId: instructors[2].id,
      categoryId: categoriesBySlug['veterinary'],
      isFree: true,
      difficulty: 'BEGINNER' as const,
      featuredOrder: 3,
      titleAr: 'أساسيات الأمان الحيوي ومكافحة الأوبئة',
      titleEn: 'Biosecurity Fundamentals & Epidemic Control',
      subtitleAr: 'كورس مجاني — بروتوكولات الأمان الحيوي لحماية القطعان',
      subtitleEn: 'Free Foundation Course — Farm biosecurity protocols to protect commercial flocks',
      descriptionAr:
        'ابدأ رحلتك في أكاديمية بوصلة بهذا الكورس المجاني التطبيقي: العزل الحيوي، برامج التطهير الفعالة، إدارة حركة الأفراد والمعدات، ومنع تسرب الأمراض الفيروسية والبكتيرية.',
      descriptionEn:
        'Start free with practical conceptual, structural, and operational biosecurity protocols, disinfectant selection, and traffic control.',
      thumbnailUrl: '/images/brand/course-biosecurity.webp',
      durationMinutes: 150,
      learningObjectives: [
        'بناء خطة أمان حيوي عملية للمزرعة بخطوات قابلة للتطبيق',
        'اختيار المطهرات المناسبة حسب نوع المسبب المرضي ودرجة العسر',
        'إدارة سجل الزوار وحركة المركبات والمخلفات الآمنة',
      ],
      requirements: ['لا توجد متطلبات مسبقة — متاح مجانًا للطلاب والخريجين'],
      sections: [
        {
          titleAr: 'الوحدة الأولى: ركائز الأمان الحيوي',
          sortOrder: 1,
          lessons: [
            {
              stableKey: 'bio-pillars',
              titleAr: 'الأمان الحيوي التصوري والهيكلي والتشغيلي',
              type: 'ARTICLE' as const,
              isFreePreview: true,
              durationSeconds: 480,
              sortOrder: 1,
              articleContentAr:
                'ينقسم الأمان الحيوي إلى ثلاثة مستويات متكاملة: التصوري (اختيار الموقع والبعد عن المزارع الأخرى)، الهيكلي (الأسوار ومغاطس التطهير)، والتشغيلي (الانضباط اليومي للعمال والزوار).',
            },
            {
              stableKey: 'bio-quiz',
              titleAr: 'اختبار الأمان الحيوي التطبيقي',
              type: 'QUIZ' as const,
              isFreePreview: true,
              durationSeconds: 300,
              sortOrder: 2,
              quizId: bioQuiz.id,
            },
          ],
        },
      ],
    },
    {
      slug: 'vet-marketing-strategies',
      instructorId: instructors[3].id,
      categoryId: categoriesBySlug['marketing-sales'],
      isFree: false,
      difficulty: 'INTERMEDIATE' as const,
      featuredOrder: 4,
      titleAr: 'التسويق البيطري واستراتيجيات البيع',
      titleEn: 'Veterinary Marketing & Sales Strategy',
      subtitleAr: 'بناء مسيرة المندوب الطبي ومدير المبيعات في السوق البيطري',
      subtitleEn: 'Building consultative medical sales and regional management skills in agribusiness',
      descriptionAr:
        'تعلم مهارات البيع الاستشاري للأدوية واللقاحات والأعلاف البيطرية، إدارة مناطق البيع، التفاوض مع الموزعين وأصحاب المزارع، ومتابعة التحصيل والأهداف البيعية.',
      descriptionEn:
        'Learn consultative selling for veterinary pharma, vaccines, and feed, territory planning, distributor negotiation, and account growth.',
      thumbnailUrl: '/images/brand/course-vet-marketing.webp',
      durationMinutes: 220,
      learningObjectives: [
        'إدارة الزيارة البيعية للمزرعة أو العيادة باحترافية',
        'التعامل مع الاعتراضات السعرية والفنية بثقة',
        'بناء خطة منطقة بيعية ورفع معدل الاحتفاظ بالعملاء',
      ],
      requirements: ['مناسب لطلاب وخريجي الطب البيطري والزراعة والعاملين بالمبيعات'],
      sections: [
        {
          titleAr: 'الوحدة الأولى: البيع الاستشاري في الأجريبيزنس',
          sortOrder: 1,
          lessons: [
            {
              stableKey: 'mkt-consultative',
              titleAr: 'من البيع التقليدي إلى الشراكة الاستشارية مع المربي',
              type: 'ARTICLE' as const,
              isFreePreview: true,
              durationSeconds: 600,
              sortOrder: 1,
              articleContentAr:
                'المربي لا يشتري عبوة دواء فقط؛ بل يشتري أمان القطيع وتقليل النفوق وزيادة العائد. يتناول الدرس خطوات بناء الثقة وتحليل احتياج العميل قبل طرح الحل.',
            },
          ],
        },
      ],
    },
  ];

  const coursesBySlug: Record<string, string> = {};
  for (const c of coursesSeed) {
    let existing = await prisma.course.findUnique({ where: { slug: c.slug } });
    if (!existing) {
      existing = await prisma.course.create({
        data: {
          slug: c.slug,
          instructorId: c.instructorId,
          categoryId: c.categoryId,
          status: 'PUBLISHED',
          isFree: c.isFree,
          difficulty: c.difficulty,
          publishedAt: new Date(),
          featuredOrder: c.featuredOrder,
        },
      });
      const version = await prisma.courseVersion.create({
        data: {
          courseId: existing.id,
          versionNumber: 1,
          status: 'PUBLISHED',
          titleAr: c.titleAr,
          titleEn: (c as any).titleEn ?? null,
          subtitleAr: c.subtitleAr,
          subtitleEn: (c as any).subtitleEn ?? null,
          descriptionAr: c.descriptionAr,
          descriptionEn: (c as any).descriptionEn ?? null,
          thumbnailUrl: c.thumbnailUrl,
          durationMinutes: c.durationMinutes,
          learningObjectives: c.learningObjectives,
          requirements: c.requirements,
          submittedAt: new Date(),
          reviewedById: admin.id,
          reviewedAt: new Date(),
          reviewNotes: 'معتمد ومنشور عند الإطلاق',
          publishedById: admin.id,
          publishedAt: new Date(),
          sections: {
            create: c.sections.map((sec) => ({
              titleAr: sec.titleAr,
              sortOrder: sec.sortOrder,
              lessons: {
                create: sec.lessons.map((l) => ({
                  stableKey: l.stableKey,
                  titleAr: l.titleAr,
                  type: l.type,
                  isFreePreview: l.isFreePreview,
                  durationSeconds: l.durationSeconds,
                  sortOrder: l.sortOrder,
                  articleContentAr: l.articleContentAr,
                  quizId: 'quizId' in l ? l.quizId : undefined,
                })),
              },
            })),
          },
        },
      });
      await prisma.course.update({
        where: { id: existing.id },
        data: { publishedVersionId: version.id, draftVersionId: version.id },
      });
    }
    coursesBySlug[c.slug] = existing.id;
  }

  // 4. Learning Paths (reusing existing courses without duplication)
  const poultryPath = await prisma.learningPath.upsert({
    where: { slug: 'poultry-specialist-path' },
    update: {},
    create: {
      slug: 'poultry-specialist-path',
      titleAr: 'مسار أخصائي إنتاج وإدارة الدواجن',
      titleEn: 'Poultry Production & Farm Specialist Track',
      subtitleAr: 'من الأمان الحيوي إلى إدارة المزارع وصياغة العلائق',
      subtitleEn: 'From biosecurity through farm operations and feed formulation',
      descriptionAr:
        'مسار تعليمي متسلسل يربط بين الأمان الحيوي وإدارة مزارع الدواجن وتغذيتها لتأهيل الطالب أو الخريج لقيادة العنابر والمزارع بكفاءة.',
      descriptionEn:
        'Sequential specialization linking biosecurity, commercial poultry management, and diet formulation.',
      thumbnailUrl: '/images/brand/track-poultry.webp',
      learningObjectives: [
        'إتقان الأمان الحيوي ومنع الأوبئة',
        'قيادة التشغيل اليومي لمزارع الدواجن',
        'تصميم العلائق وتحسين معامل التحويل الغذائي',
      ],
      completionCriteria: { requireAllCourses: true, minQuizAveragePercent: 70 },
      status: 'PUBLISHED',
      publishedAt: new Date(),
      featuredOrder: 1,
      courses: {
        create: [
          { courseId: coursesBySlug['biosecurity-fundamentals'], sortOrder: 1, isRequired: true },
          { courseId: coursesBySlug['poultry-farm-management'], sortOrder: 2, isRequired: true },
          { courseId: coursesBySlug['poultry-feed-formulation'], sortOrder: 3, isRequired: true },
        ],
      },
    },
  });

  const vetCareerPath = await prisma.learningPath.upsert({
    where: { slug: 'vet-commercial-leader-path' },
    update: {},
    create: {
      slug: 'vet-commercial-leader-path',
      titleAr: 'مسار القيادة التجارية والتسويق البيطري',
      titleEn: 'Veterinary Commercial Leadership Track',
      subtitleAr: 'من الطالب إلى المندوب الطبي ومدير المنطقة',
      subtitleEn: 'From veterinary graduate to medical rep and territory leader',
      descriptionAr:
        'يجمع هذا المسار بين المعرفة الفنية بالأمان الحيوي وإدارة المزارع وبين مهارات التسويق والبيع الاستشاري في شركات الأدوية والأعلاف البيطرية.',
      descriptionEn:
        'Unites field biosecurity literacy with consultative commercial marketing across animal health companies.',
      thumbnailUrl: '/images/brand/track-mkt.webp',
      learningObjectives: [
        'فهم لغة المربي والمزارع واحتياجات القطيع',
        'بناء علاقات مستدامة مع الموزعين وكبار العملاء',
        'التخطيط لمسار التدرج الوظيفي من مندوب إلى مدير مبيعات',
      ],
      completionCriteria: { requireAllCourses: true, minQuizAveragePercent: 70 },
      status: 'PUBLISHED',
      publishedAt: new Date(),
      featuredOrder: 2,
      courses: {
        create: [
          { courseId: coursesBySlug['biosecurity-fundamentals'], sortOrder: 1, isRequired: true },
          { courseId: coursesBySlug['vet-marketing-strategies'], sortOrder: 2, isRequired: true },
          { courseId: coursesBySlug['poultry-farm-management'], sortOrder: 3, isRequired: false },
        ],
      },
    },
  });

  // 5. Diplomas (140-hour Poultry Diploma + Vet Marketing Diploma reusing existing courses)
  const poultryDiploma = await prisma.diploma.upsert({
    where: { slug: 'poultry-farm-management-diploma' },
    update: {},
    create: {
      slug: 'poultry-farm-management-diploma',
      titleAr: 'الدبلومة المهنية في إدارة مزارع الدواجن',
      titleEn: 'Professional Diploma in Poultry Farm Management',
      subtitleAr: '١٤٠ ساعة — ١٢ وحدة و١٠ مهام محاكاة عملية',
      subtitleEn: '140 Hours — 12 Modules & 10 Field Decision Simulations',
      descriptionAr:
        'بدل ما تحفظ، تدير مزرعة افتراضية وتواجه عشر مهام قرار، وتتعلم من نتيجة كل قرار. تشمل الكورسات الأساسية في الأمان الحيوي وإدارة المزارع وصياغة العلائق مع مشروع تخرج تطبيقي.',
      descriptionEn:
        'Manage simulated production cycles across 10 operational decisions covering biosecurity, climate control, nutrition, and a capstone graduation plan.',
      thumbnailUrl: '/images/brand/course-farm-management.webp',
      totalHours: 140,
      hourBreakdown: [
        { label: '٧٠ ساعة محتوى أساسي', hours: 70, color: '#6f86ff' },
        { label: '٣٠ ساعة تطبيق عملي', hours: 30, color: '#9bb0ff' },
        { label: '٢٠ ساعة دراسات حالة', hours: 20, color: '#1fa574' },
        { label: '٢٠ ساعة مشروع التخرج', hours: 20, color: '#f5b94a' },
      ],
      completionRequirements: {
        requireAllCourses: true,
        minAssessmentScorePercent: 75,
        requireFinalProject: true,
      },
      hasOptionalFinalProject: false,
      certificateEnabled: true,
      status: 'PUBLISHED',
      publishedAt: new Date(),
      featuredOrder: 1,
      courses: {
        create: [
          { courseId: coursesBySlug['biosecurity-fundamentals'], sortOrder: 1, isRequired: true },
          { courseId: coursesBySlug['poultry-farm-management'], sortOrder: 2, isRequired: true },
          { courseId: coursesBySlug['poultry-feed-formulation'], sortOrder: 3, isRequired: true },
        ],
      },
      assessments: {
        create: [
          {
            titleAr: 'مشروع التخرج: خطة تشغيل دورة تسمين متكاملة (٥٠ ألف طائر)',
            descriptionAr:
              'قدّم خطة متكاملة تشمل الأمان الحيوي، جدول العلف والتكلفة المتوقعة، ومنحنى درجات الحرارة والتهوية.',
            isFinalProject: true,
            isOptional: false,
            passingScorePercent: 75,
            sortOrder: 1,
          },
        ],
      },
    },
  });

  const mktDiploma = await prisma.diploma.upsert({
    where: { slug: 'vet-marketing-sales-diploma' },
    update: {},
    create: {
      slug: 'vet-marketing-sales-diploma',
      titleAr: 'الدبلومة المهنية في التسويق والمبيعات للشركات البيطرية',
      titleEn: 'Professional Diploma in Veterinary Marketing & Sales',
      subtitleAr: 'من الأساسيات إلى الاحتراف لمن يعمل في شركات الأدوية والأعلاف والمنتجات البيطرية',
      subtitleEn: 'Foundation to executive readiness for animal health & feed commercial teams',
      descriptionAr:
        'تغطي الأساسيات، التسويق الرقمي، بناء العلامة التجارية، استراتيجيات المبيعات، التحليل والبيانات، والاحتراف وبناء المسيرة المهنية.',
      descriptionEn:
        'Covers field commercial fundamentals, digital branding, sales strategy, market analytics, and career leadership.',
      thumbnailUrl: '/images/brand/course-vet-marketing.webp',
      totalHours: 90,
      hourBreakdown: [
        { label: '٤٠ ساعة استراتيجيات ومبيعات', hours: 40, color: '#6f86ff' },
        { label: '٢٥ ساعة تسويق رقمي وبناء علامة', hours: 25, color: '#9bb0ff' },
        { label: '١٥ ساعة تحليل بيانات السوق', hours: 15, color: '#1fa574' },
        { label: '١٠ ساعات خطة مسار مهني', hours: 10, color: '#f5b94a' },
      ],
      completionRequirements: {
        requireAllCourses: true,
        minAssessmentScorePercent: 70,
        requireFinalProject: false,
      },
      hasOptionalFinalProject: true,
      certificateEnabled: true,
      status: 'PUBLISHED',
      publishedAt: new Date(),
      featuredOrder: 2,
      courses: {
        create: [
          { courseId: coursesBySlug['vet-marketing-strategies'], sortOrder: 1, isRequired: true },
          { courseId: coursesBySlug['biosecurity-fundamentals'], sortOrder: 2, isRequired: true },
        ],
      },
    },
  });

  // 6. Academy-wide Memberships (Monthly & Annual) + Revisions
  const existingMonthly = await prisma.membershipPlan.findUnique({ where: { slug: 'monthly' } });
  if (!existingMonthly) {
    const monthly = await prisma.membershipPlan.create({
      data: {
        slug: 'monthly',
        interval: 'MONTHLY',
        nameAr: 'العضوية الشهرية الشاملة',
        nameEn: 'All-Access Monthly Membership',
        descriptionAr: 'وصول كامل شهريًا لجميع الكورسات والمسارات والدبلومات المشمولة في الأكاديمية مع الاختبارات والشهادات.',
        descriptionEn: 'Full monthly access to all included courses, tracks, diplomas, quizzes, and certificates.',
        priceCents: 39900,
        compareAtPriceCents: 60000,
        discountLabelAr: 'عرض الإطلاق ٣٣٪',
        discountLabelEn: 'Launch Offer 33% Off',
        currency: 'EGP',
        isActive: true,
        isVisible: true,
        sortOrder: 1,
      },
    });
    const monthlyRev = await prisma.membershipPlanRevision.create({
      data: {
        planId: monthly.id,
        versionNumber: 1,
        priceCents: monthly.priceCents,
        entitlementMode: 'FOLLOW_LATEST_PLAN',
        notesAr: 'النسخة التأسيسية للعضوية الشهرية',
        createdById: admin.id,
        courses: {
          create: Object.values(coursesBySlug).map((courseId) => ({ courseId })),
        },
        learningPaths: {
          create: [{ learningPathId: poultryPath.id }, { learningPathId: vetCareerPath.id }],
        },
        diplomas: {
          create: [{ diplomaId: poultryDiploma.id }, { diplomaId: mktDiploma.id }],
        },
      },
    });
    await prisma.membershipPlan.update({
      where: { id: monthly.id },
      data: { currentRevisionId: monthlyRev.id },
    });
  }

  const existingAnnual = await prisma.membershipPlan.findUnique({ where: { slug: 'annual' } });
  if (!existingAnnual) {
    const annual = await prisma.membershipPlan.create({
      data: {
        slug: 'annual',
        interval: 'ANNUAL',
        nameAr: 'العضوية السنوية الاحترافية',
        nameEn: 'Pro Annual Membership',
        descriptionAr: 'أفضل قيمة: وصول سنوي كامل لكل الكورسات والمسارات والدبلومات والتحديثات المستمرة مع أولوية التقييمات والشهادات.',
        descriptionEn: 'Best value: full annual access across all programs, continuous updates, and priority project reviews.',
        priceCents: 299000,
        compareAtPriceCents: 478800,
        discountLabelAr: 'وفّر ٣٨٪ سنويًا',
        discountLabelEn: 'Save 38% Annually',
        currency: 'EGP',
        isActive: true,
        isVisible: true,
        sortOrder: 2,
      },
    });
    const annualRev = await prisma.membershipPlanRevision.create({
      data: {
        planId: annual.id,
        versionNumber: 1,
        priceCents: annual.priceCents,
        entitlementMode: 'FOLLOW_LATEST_PLAN',
        notesAr: 'النسخة التأسيسية للعضوية السنوية',
        createdById: admin.id,
        courses: {
          create: Object.values(coursesBySlug).map((courseId) => ({ courseId })),
        },
        learningPaths: {
          create: [{ learningPathId: poultryPath.id }, { learningPathId: vetCareerPath.id }],
        },
        diplomas: {
          create: [{ diplomaId: poultryDiploma.id }, { diplomaId: mktDiploma.id }],
        },
      },
    });
    await prisma.membershipPlan.update({
      where: { id: annual.id },
      data: { currentRevisionId: annualRev.id },
    });
  }

  // Give demo student an active subscription so local verification works immediately
  const annualPlan = await prisma.membershipPlan.findUnique({ where: { slug: 'annual' } });
  if (annualPlan?.currentRevisionId) {
    const existingSub = await prisma.subscription.findFirst({
      where: { userId: demoStudent.id, status: 'ACTIVE' },
    });
    if (!existingSub) {
      await prisma.subscription.create({
        data: {
          userId: demoStudent.id,
          planId: annualPlan.id,
          planRevisionId: annualPlan.currentRevisionId,
          status: 'ACTIVE',
          currentPeriodStart: new Date(),
          currentPeriodEnd: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
          autoRenewSupported: false,
        },
      });
    }
  }

  // 7. CMS Pages, Testimonials, Partners, FAQs & Site Settings
  await prisma.cmsPage.upsert({
    where: { slug: 'home' },
    update: {},
    create: {
      slug: 'home',
      titleAr: 'أكاديمية بوصلة | من الطالب إلى المدير',
      seoTitleAr: 'أكاديمية بوصلة | من الطالب إلى المدير في الطب البيطري والأجريبيزنس',
      seoDescriptionAr:
        'مسارات تعليمية وتدريبية عملية في القطاع البيطري والأجريبيزنس، من التعلّم إلى الاحتراف عبر عضوية أكاديمية شاملة.',
      isPublished: true,
      updatedById: admin.id,
      sections: {
        hero: {
          titleAr: 'أكاديمية بوصلة',
          sloganAr: 'من الطالب إلى المدير',
          subtitleAr:
            'مستقبل التعليم البيطري والأجريبيزنس: مسارات عملية من أول سنة في الكلية حتى قيادة المزرعة أو المصنع أو الشركة.',
          leadAr: 'مسارات تعليمية وتدريبية تطوّر مهاراتك العملية، وتجهّزك لسوق العمل المصري والعربي.',
          heroImageUrl: '/images/brand/hero-banner.webp',
          promoBadgeAr: 'ابدأ مجانًا بكورس الأمان الحيوي أو اشترك في العضوية الشاملة',
        },
        stats: [
          { value: '+5000', label: 'طالب نشط' },
          { value: '+200', label: 'فرصة تدريب وشغل' },
          { value: '+50', label: 'شركة شريكة' },
          { value: '4.9 ★', label: 'متوسط التقييم' },
        ],
        personas: [
          {
            titleAr: 'طالب في الكلية',
            subtitleAr: 'أبني أساس مهني قبل التخرج',
            recommendedCourseSlug: 'biosecurity-fundamentals',
            steps: [
              ['سنة أولى وثانية: الأساس', '٤–٦ أسابيع'],
              ['سنة ثالثة: التطبيق', '٦–٨ أسابيع'],
              ['سنة رابعة: التخصص', '٨–١٢ أسبوعًا'],
              ['قبل التخرج: الانطلاق', '٢–٣ أسابيع'],
            ],
          },
          {
            titleAr: 'خريج جديد',
            subtitleAr: 'أدخل سوق العمل بثقة',
            recommendedCourseSlug: 'poultry-farm-management',
            steps: [
              ['الأساس المشترك', '٢–٣ أسابيع'],
              ['التخصص', '٨–١٢ أسبوعًا'],
              ['التعميق المهني', '٤–٦ أسابيع'],
              ['الانطلاق', 'أسبوعان'],
            ],
          },
          {
            titleAr: 'شغال في شركة أو مصنع',
            subtitleAr: 'أتطور وأترقى في شغلي',
            recommendedCourseSlug: 'vet-marketing-strategies',
            steps: [
              ['ابدأ بالأساس', '٤–٦ أسابيع'],
              ['طبّق في موقعك', '٦–٨ أسابيع'],
              ['ارتقِ بمستواك', '٤–٦ أسابيع'],
            ],
          },
          {
            titleAr: 'مدير أو صاحب منشأة',
            subtitleAr: 'أطوّر فريقي ومنشأتي',
            recommendedCourseSlug: 'poultry-farm-management',
            steps: [
              ['تأسيس الفريق', '٤–٦ أسابيع'],
              ['رفع الكفاءة', '٦–٨ أسابيع'],
              ['الإدارة والنمو', '٤–٦ أسابيع'],
            ],
          },
        ],
      },
    },
  });

  const staticPages = [
    {
      slug: 'about',
      titleAr: 'عن أكاديمية بوصلة',
      titleEn: 'About BOSLA Academy',
      seoTitleAr: 'عن أكاديمية بوصلة | رؤيتنا ورسالتنا',
      seoTitleEn: 'About BOSLA Academy | Vision & Mission',
      seoDescriptionAr: 'منصة الأجري-بيزنس الأولى لتأهيل طلاب وخريجي الطب البيطري والزراعة من الطالب إلى المدير.',
      seoDescriptionEn: 'The leading veterinary & agribusiness academy preparing students and graduates from student to manager.',
      sections: {
        bodyAr:
          'تعمل أكاديمية بوصلة على سد الفجوة بين الدراسة الأكاديمية ومتطلبات التشغيل الفعلي في المزارع ومصانع الأعلاف وشركات الأدوية البيطرية عبر مسارات عملية ودبلومات تطبيقية يقودها خبراء الصناعة.',
        bodyEn:
          'BOSLA Academy bridges the gap between academic study and real operational leadership across commercial farms, feed mills, and veterinary agribusinesses through hands-on tracks and industry-led applied diplomas.',
      },
    },
    {
      slug: 'contact',
      titleAr: 'تواصل معنا',
      titleEn: 'Contact Us',
      seoTitleAr: 'تواصل مع فريق أكاديمية بوصلة',
      seoTitleEn: 'Contact BOSLA Academy Team',
      seoDescriptionAr: 'تواصل مع خدمة الطلاب أو اطلب برامج تدريب مخصصة للشركات والمصانع.',
      seoDescriptionEn: 'Reach student support or request tailored corporate and farm training programs.',
      sections: {
        whatsapp: '+201001226683',
        email: 'support@boslaagri.com',
        addressAr: 'القاهرة، جمهورية مصر العربية',
        addressEn: 'Cairo, Egypt',
      },
    },
  ];
  const canonicalPolicies = [
    {
      slug: 'privacy',
      titleAr: 'سياسة الخصوصية — أكاديمية بوصلة (Bosla Academy)',
      titleEn: 'Privacy Policy — BOSLA Academy',
      seoTitleAr: 'سياسة الخصوصية — أكاديمية بوصلة (Bosla Academy)',
      seoTitleEn: 'Privacy Policy — BOSLA Academy',
      seoDescriptionAr:
        'سياسة الخصوصية — أكاديمية بوصلة (Bosla Academy): كيفية جمع البيانات واستخدامها وحمايتها وتعديلها أو حذفها.',
      seoDescriptionEn:
        'Privacy Policy — BOSLA Academy: how personal data is collected, used, safeguarded, and updated or deleted.',
      legacyBodiesAr: [
        'تلتزم أكاديمية بوصلة بحماية خصوصية بياناتك الشخصية والتعليمية. نستخدم أعلى معايير التشفير والحماية لبيانات الحساب ولا نشارك بياناتك مع أطراف خارجية غير مصرح لها.',
        'تلتزم أكاديمية بوصلة بحماية خصوصية بيانات المتدربين والمدربين وفق أعلى معايير الأمان. يتم حفظ كلمات المرور وبيانات الدخول بأحدث أساليب التشفير والحماية دون تخزين أي مفاتيح خاصة على الخادم.',
      ],
      clausesAr: [
        'تجمع أكاديمية بوصلة البيانات اللازمة لتقديم خدماتها فقط: الاسم، ورقم الهاتف، والبريد الإلكتروني عند التسجيل في الدورات أو طلب الكتاب أو الخدمات.',
        'تُستخدم هذه البيانات لتسجيلك في الدورات، ومتابعة تقدمك، وتوصيل الطلبات، والتواصل معك بخصوص طلبك أو دورتك فقط.',
        'لا نبيع بياناتك أو نشاركها مع أي طرف ثالث، إلا إذا كان ذلك ضروريًا لتقديم الخدمة (مثل مزودي الخدمات التقنية اللازمة لتشغيل المنصة) أو إذا طلب القانون ذلك.',
        'يمكنك طلب تعديل بياناتك أو حذفها بالتواصل معنا عبر واتساب 01001226683 أو عبر موقع bosla.academy.',
        'الموقع قد يستخدم ملفات تعريف الارتباط (Cookies) لتحسين تجربة الاستخدام وقياس الأداء.',
      ],
      clausesEn: [
        'BOSLA Academy collects only the data necessary to provide its services: name, phone number, and email address when enrolling in courses or ordering the book or services.',
        'This data is used solely to enroll you in courses, track your progress, deliver orders, and contact you regarding your order or course.',
        'We do not sell your data or share it with any third party, except when necessary to deliver the service (such as technical providers required to operate the platform) or when required by law.',
        'You may request to update or delete your data by contacting us via WhatsApp on 01001226683 or through bosla.academy.',
        'The website may use cookies to improve user experience and measure performance.',
      ],
    },
    {
      slug: 'terms',
      titleAr: 'الشروط والأحكام — أكاديمية بوصلة (Bosla Academy)',
      titleEn: 'Terms & Conditions — BOSLA Academy',
      seoTitleAr: 'الشروط والأحكام — أكاديمية بوصلة (Bosla Academy)',
      seoTitleEn: 'Terms & Conditions — BOSLA Academy',
      seoDescriptionAr:
        'الشروط والأحكام — أكاديمية بوصلة (Bosla Academy): شروط التسجيل والمحتوى التعليمي والشهادات والدفع.',
      seoDescriptionEn:
        'Terms & Conditions — BOSLA Academy: platform usage rules, pricing, course content licensing, certificates, and payments.',
      legacyBodiesAr: [
        'العضوية شخصية وتمنحك حق الوصول إلى المحتوى التعليمي المشمول طوال فترة الاشتراك الساري. يُحظر إعادة توزيع أو مشاركة الفيديوهات أو المواد التدريبية خارج المنصة.',
        'الحساب الشخصي في أكاديمية بوصلة مخصص للاستخدام الفردي من قبل صاحب العضوية ولا يجوز مشاركة بيانات الدخول أو إعادة نشر الدروس المرئية أو المرفقات خارج المنصة.',
      ],
      clausesAr: [
        'باستخدامك موقع bosla.academy أو التسجيل في دورات أكاديمية بوصلة، فأنت توافق على هذه الشروط.',
        'تظهر الأسعار بالجنيه المصري داخل مصر، وقد يظهر سعر دولي بالدولار الأمريكي خارج مصر. يظهر المبلغ والعملة قبل تأكيد الشراء.',
        'المحتوى التعليمي (فيديوهات، ملفات، اختبارات) مخصص للاستخدام الشخصي للمشترك فقط، ولا يجوز نسخه أو إعادة نشره أو بيعه.',
        'تحتفظ الأكاديمية بحق تحديث محتوى الدورات أو مواعيدها، مع إبلاغ المشتركين بأي تغيير جوهري.',
        'شهادات إتمام الدورات تُمنح للمشتركين الذين يستوفون متطلبات الدورة كما هو معلن في وصفها.',
        'الدفع يتم عبر وسائل الدفع المتاحة على الموقع وقت الشراء.',
        'لأي استفسار أو شكوى: واتساب 01001226683 أو عبر موقع bosla.academy.',
      ],
      clausesEn: [
        'By using bosla.academy or enrolling in BOSLA Academy courses, you agree to these terms.',
        'Prices are displayed in Egyptian pounds in Egypt. An international price in US dollars may be shown outside Egypt. The amount and currency are displayed before purchase confirmation.',
        'Educational content (videos, files, quizzes) is intended for the subscriber’s personal use only, and may not be copied, republished, or sold.',
        'The Academy reserves the right to update course content or schedules, while notifying subscribers of any material change.',
        'Course completion certificates are granted to subscribers who satisfy the course requirements as announced in its description.',
        'Payment is made through the payment methods available on the website at the time of purchase.',
        'For any inquiry or complaint: WhatsApp 01001226683 or via bosla.academy.',
      ],
    },
    {
      slug: 'return-refund',
      titleAr: 'سياسة الاستبدال والاسترجاع — أكاديمية بوصلة (Bosla Academy)',
      titleEn: 'Return & Refund Policy — BOSLA Academy',
      seoTitleAr: 'سياسة الاستبدال والاسترجاع — أكاديمية بوصلة (Bosla Academy)',
      seoTitleEn: 'Return & Refund Policy — BOSLA Academy',
      seoDescriptionAr:
        'سياسة الاستبدال والاسترجاع — أكاديمية بوصلة (Bosla Academy): ضوابط المحتوى الرقمي والرد خلال 5 أيام عمل.',
      seoDescriptionEn:
        'Return & Refund Policy — BOSLA Academy: digital course refund rules, free first module, and 5 business days processing.',
      legacyBodiesAr: [],
      clausesAr: [
        'أكاديمية بوصلة منصة تعليمية إلكترونية تقدم دورات تدريبية في مجال الطب البيطري والإنتاج الحيواني والدواجن والأعلاف وإدارة المزارع والتسويق البيطري.',
        'الدورة الأولى (الوحدة الأولى) مجانية في العروض المعلنة على الموقع.',
        'بعد بدء الوصول إلى المحتوى المدفوع للدورة، لا يمكن استرجاع المبلغ، لأن المحتوى رقمي ويُتاح بالكامل للمشترك فور الدفع.',
        'إذا لم يتمكن المشترك من الوصول إلى الدورة بسبب مشكلة تقنية من جانب الأكاديمية، يتم حل المشكلة أو تحويله إلى دورة بديلة بنفس القيمة، أو استرداد المبلغ خلال 5 أيام عمل من تاريخ الطلب.',
        'طلبات الاسترجاع تُرسل عبر واتساب على الرقم 01001226683 أو عبر موقع bosla.academy، مع ذكر اسم المشترك ورقم الطلب.',
      ],
      clausesEn: [
        'BOSLA Academy is an online educational platform offering training courses in veterinary medicine, livestock and poultry production, animal feed, farm management, and veterinary marketing.',
        'The first course (first unit) is free in offers announced on the website.',
        'After access to paid course content begins, refunds are not available because the content is digital and made available in full to the subscriber immediately upon payment.',
        'If a subscriber is unable to access the course due to a technical issue on the Academy’s part, the issue will be resolved, the subscriber will be transferred to an alternative course of the same value, or the amount will be refunded within 5 business days from the request date.',
        'Refund requests are sent via WhatsApp to 01001226683 or via bosla.academy, stating the subscriber’s name and order number.',
      ],
    },
  ];

  const metaAr = ['بيانات النشاط:', 'رقم التسجيل الضريبي: 508726530', 'الموقع: Cairo, Egypt'];
  const metaEn = ['Business Information:', 'Tax Registration Number: 508726530', 'Location: Cairo, Egypt'];

  for (const page of staticPages) {
    await prisma.cmsPage.upsert({
      where: { slug: page.slug },
      update: {},
      create: { ...page, isPublished: true, updatedById: admin.id },
    });
  }

  for (const pol of canonicalPolicies) {
    const bodyAr = [pol.clausesAr.join('\n'), '', ...metaAr].join('\n');
    const bodyEn = [pol.clausesEn.join('\n'), '', ...metaEn].join('\n');
    const existing = await prisma.cmsPage.findUnique({ where: { slug: pol.slug } });
    const prevSec =
      existing?.sections && typeof existing.sections === 'object' && !Array.isArray(existing.sections)
        ? (existing.sections as Record<string, unknown>)
        : {};
    const prevBodyAr = typeof prevSec.bodyAr === 'string' ? prevSec.bodyAr.trim() : '';
    const canUpgradeLegacy =
      Boolean(existing) &&
      prevSec.adminEditedAr !== true &&
      prevSec.policyImportVersion !== 'bosla-policies-2026-12' &&
      (!prevBodyAr || pol.legacyBodiesAr.includes(prevBodyAr));

    const sectionsPayload = {
      ...prevSec,
      bodyAr,
      bodyEn: prevSec.adminEditedEn === true && typeof prevSec.bodyEn === 'string' ? prevSec.bodyEn : bodyEn,
      clausesAr: pol.clausesAr,
      clausesEn: pol.clausesEn,
      businessMetaAr: {
        heading: metaAr[0],
        taxLabel: metaAr[1],
        locationLabel: metaAr[2],
      },
      businessMetaEn: {
        heading: metaEn[0],
        taxLabel: metaEn[1],
        locationLabel: metaEn[2],
      },
      policyImportVersion: 'bosla-policies-2026-12',
      enReviewStatus: prevSec.adminEditedEn === true ? (prevSec.enReviewStatus || 'PUBLISHED') : 'PENDING_REVIEW',
      adminEditedAr: false,
      adminEditedEn: prevSec.adminEditedEn === true,
    };

    if (!existing) {
      await prisma.cmsPage.create({
        data: {
          slug: pol.slug,
          titleAr: pol.titleAr,
          titleEn: pol.titleEn,
          seoTitleAr: pol.seoTitleAr,
          seoTitleEn: pol.seoTitleEn,
          seoDescriptionAr: pol.seoDescriptionAr,
          seoDescriptionEn: pol.seoDescriptionEn,
          sections: sectionsPayload as any,
          isPublished: true,
          updatedById: admin.id,
        },
      });
    } else if (canUpgradeLegacy) {
      await prisma.cmsPage.update({
        where: { slug: pol.slug },
        data: {
          titleAr: pol.titleAr,
          ...(prevSec.adminEditedEn === true ? {} : { titleEn: pol.titleEn }),
          seoTitleAr: pol.seoTitleAr,
          ...(prevSec.adminEditedEn === true ? {} : { seoTitleEn: pol.seoTitleEn }),
          seoDescriptionAr: pol.seoDescriptionAr,
          ...(prevSec.adminEditedEn === true ? {} : { seoDescriptionEn: pol.seoDescriptionEn }),
          sections: sectionsPayload as any,
          isPublished: true,
          updatedById: admin.id,
        },
      });
    }
  }

  if ((await prisma.cmsTestimonial.count()) === 0) {
    await prisma.cmsTestimonial.createMany({
      data: [
        {
          studentNameAr: 'أحمد محمد علي',
          studentNameEn: 'Ahmed Mohamed Ali',
          roleTitleAr: 'مندوب طبي',
          roleTitleEn: 'Veterinary Medical Representative',
          companyAr: 'Poulpharm Egypt',
          companyEn: 'Poulpharm Egypt',
          quoteAr: 'بوصلة غيّرت مساري تمامًا. من طالب مش عارف يروح فين، لمندوب طبي في شركة دواجن كبيرة في ٣ شهور بس.',
          quoteEn: 'BOSLA transformed my career path—from an uncertain graduate to a veterinary medical representative at a leading poultry company in three months.',
          rating: 5,
          sortOrder: 1,
        },
        {
          studentNameAr: 'منة الله كرم',
          studentNameEn: 'Mennatullah Karam',
          roleTitleAr: 'مديرة مزرعة',
          roleTitleEn: 'Poultry Farm Manager',
          companyAr: 'Delta Farms Group',
          companyEn: 'Delta Farms Group',
          quoteAr: 'الكورسات العملية والإرشاد فرّقوا معايا كتير. حسيت إني بتعلم من ناس شايفة السوق من جوّه مش من بره.',
          quoteEn: 'The practical courses and mentorship made a real difference—learning directly from operators who know the market from the inside.',
          rating: 5,
          sortOrder: 2,
        },
        {
          studentNameAr: 'عمر السيد',
          studentNameEn: 'Omar El-Sayed',
          roleTitleAr: 'أخصائي تغذية',
          roleTitleEn: 'Animal Nutrition Specialist',
          companyAr: 'Cargill Egypt',
          companyEn: 'Cargill Egypt',
          quoteAr: 'بوصلة تستاهل أضعاف سعرها. خريطة المسار اللي أخدتها وضّحت لي كل خطوة محتاج أعملها.',
          quoteEn: 'BOSLA is worth far more than its cost—the structured career roadmap clarified every technical step I needed to master.',
          rating: 5,
          sortOrder: 3,
        },
      ],
    });
  }

  if ((await prisma.cmsPartner.count()) === 0) {
    await prisma.cmsPartner.createMany({
      data: [
        {
          nameAr: 'شركة تراست كير Trust Care',
          nameEn: 'Trust Care',
          logoUrl: '/images/brand/partner-trust-care.webp',
          descriptionAr: 'شريك نجاح في التدريب التطبيقي للقطاع البيطري.',
          descriptionEn: 'Success partner in applied veterinary workforce readiness.',
          sortOrder: 1,
        },
        {
          nameAr: 'أمّات OMMAT',
          nameEn: 'OMMAT Poultry',
          logoUrl: '/images/brand/partner-ommat.webp',
          descriptionAr: 'شريك نجاح في صناعة الدواجن وإنتاج الأمهات.',
          descriptionEn: 'Success partner in commercial poultry production and breeder operations.',
          sortOrder: 2,
        },
      ],
    });
  }

  if ((await prisma.cmsFaq.count()) === 0) {
    await prisma.cmsFaq.createMany({
      data: [
        {
          questionAr: 'هل المحتوى مناسب لطلاب لسه بيدرسوا؟',
          questionEn: 'Is the curriculum suitable for current university students?',
          answerAr: 'أيوه، المحتوى مرتب من الأساسيات للاحترافية، ومناسب من السنة الأولى حتى الخريجين الجدد.',
          answerEn: 'Yes. Courses progress smoothly from foundational field concepts to advanced operations, suitable from Year 1 through graduation.',
          sortOrder: 1,
        },
        {
          questionAr: 'هل في فرص تدريب وشغل حقيقية؟',
          questionEn: 'Are real internships and job opportunities available?',
          answerAr: 'بنعمل شراكات مع شركات في الأجريبيزنس، وتقدر تقدّم على الفرص المتاحة من خلال المنصة.',
          answerEn: 'We partner directly with active agribusiness employers so qualified trainees can apply to published openings from the careers portal.',
          sortOrder: 2,
        },
        {
          questionAr: 'أنا شغال بدوام كامل، هل ينفع معايا؟',
          questionEn: 'Can I study while working full time?',
          answerAr: 'أيوه، التعلّم أونلاين ومرن، فتقدر تتعلم بعد ساعات العمل وتطبّق مباشرة في موقعك.',
          answerEn: 'Yes. All modules are on-demand and mobile-friendly so working professionals can study flexibly and apply insights directly on site.',
          sortOrder: 3,
        },
        {
          questionAr: 'هل في متابعة ودعم؟',
          questionEn: 'Is mentorship and support included?',
          answerAr: 'أيوه، فيه إرشاد من خبراء ومجتمع من الطلاب والمتخصصين وفريق دعم يساعدك.',
          answerEn: 'Yes. Courses include lesson Q&A, peer discussions, expert instructors, and dedicated platform support.',
          sortOrder: 4,
        },
      ],
    });
  }

  await prisma.siteSetting.upsert({
    where: { key: 'platform' },
    update: {},
    create: {
      key: 'platform',
      updatedById: admin.id,
      value: {
        siteNameAr: 'أكاديمية بوصلة',
        siteNameEn: 'BOSLA ACADEMY',
        sloganAr: 'من الطالب إلى المدير',
        whatsappNumber: '201001226683',
        supportEmail: 'support@boslaagri.com',
        socialLinks: {
          facebook: 'https://www.facebook.com/BoslaAgri',
          instagram: 'https://www.instagram.com/bosla_career/',
          whatsapp: 'https://wa.me/201001226683',
        },
        videoPolicy: {
          maxUploadBytes: 2147483648,
          instructorQuotaBytes: 21474836480,
          allowedQualities: ['480p', '720p', '1080p'],
          diskAlertThresholdPercent: 85,
        },
      },
    },
  });

  // 8. Specialization Finder (Database-driven career quiz & taxonomy from client reference)
  if ((await prisma.specializationQuestion.count()) === 0) {
    await prisma.specializationQuestion.createMany({
      data: [
        {
          sortOrder: 1,
          promptAr: 'أكتر مادة حبيتها في الكلية؟',
          options: [
            { label: 'التشريح والباثولوجي', weights: 'c2l1', species: '' },
            { label: 'الميكروبيولوجي والمعمل', weights: 'l2q1', species: '' },
            { label: 'التغذية والإنتاج الحيواني', weights: 'p2d1', species: '' },
            { label: 'الأدوية والفارماكولوجي', weights: 'm1c1q1', species: '' },
          ],
        },
        {
          sortOrder: 2,
          promptAr: 'تحب يومك يعدّي فين؟',
          options: [
            { label: 'في مزرعة وسط القطعان', weights: 'p2c1', species: '' },
            { label: 'في عيادة أو مستشفى بيطري', weights: 'c2', species: '' },
            { label: 'في معمل ومعدات', weights: 'l2q1', species: '' },
            { label: 'في شركة وبين العملاء', weights: 'm2d1', species: '' },
            { label: 'في مصنع وخطوط إنتاج', weights: 'k2q1p1', species: '' },
            { label: 'في المخازن والتوريد والتصدير', weights: 's2p1', species: '' },
          ],
        },
        {
          sortOrder: 3,
          promptAr: 'أي حيوان أقرب لقلبك؟',
          options: [
            { label: 'الدواجن', weights: '', species: 'p' },
            { label: 'الماشية والأبقار', weights: '', species: 'r' },
            { label: 'الحيوانات الأليفة والخيول', weights: '', species: 't' },
            { label: 'الأسماك والاستزراع المائي', weights: '', species: 'f' },
            { label: 'مش فارق معايا', weights: '', species: '' },
          ],
        },
        {
          sortOrder: 4,
          promptAr: 'مشروع تخرجك المثالي؟',
          options: [
            { label: 'تحليل بيانات أداء مزرعة', weights: 'd2p1', species: '' },
            { label: 'تجربة معملية وبحث', weights: 'l2', species: '' },
            { label: 'خطة تسويق لمنتج بيطري', weights: 'm2', species: '' },
            { label: 'حالة علاجية وتشخيص', weights: 'c2', species: '' },
            { label: 'تحسين خط إنتاج أو نظام جودة', weights: 'k2q1', species: '' },
            { label: 'خطة مالية وتشغيلية لشركة', weights: 'b2d1', species: '' },
          ],
        },
        {
          sortOrder: 5,
          promptAr: 'إيه أهم حاجة في الوظيفة؟',
          options: [
            { label: 'دخل أعلى وفرص نمو سريعة', weights: 'm2p1', species: '' },
            { label: 'استقرار ونظام واضح', weights: 'q2', species: '' },
            { label: 'خبرة علمية عميقة وسمعة', weights: 'l1c1d1', species: '' },
            { label: 'حرية وبناء مشروعي', weights: 'm1p1d1', species: '' },
          ],
        },
        {
          sortOrder: 6,
          promptAr: 'بعد التخرج عايز؟',
          options: [
            { label: 'تدريب عملي في مزرعة مباشرة', weights: 'p2c1', species: '' },
            { label: 'ماجستير ودراسات عليا', weights: 'l2d1', species: '' },
            { label: 'شركة أدوية أو أعلاف', weights: 'm1q1p1', species: '' },
            { label: 'عيادة أو مستشفى', weights: 'c2', species: '' },
            { label: 'إدارة سلسلة توريد وتصدير', weights: 's2m1', species: '' },
            { label: 'منصب إداري داخل شركة', weights: 'b2d1', species: '' },
          ],
        },
      ],
    });
  }

  if ((await prisma.specializationDomain.count()) === 0) {
    const domainsSeed: Array<{
      slug: string;
      nameAr: string;
      descriptionAr: string;
      weightsCode: string;
      speciesCode: string;
      subfields: Array<{
        nameAr: string;
        descriptionAr: string;
        leaves: Array<{ nameAr: string; courseSlug?: string }>;
      }>;
    }> = [
      {
        slug: 'poultry',
        nameAr: 'الدواجن',
        descriptionAr: 'صحة وإنتاج القطعان من الكتكوت للسوق',
        weightsCode: 'p2c1',
        speciesCode: 'p',
        subfields: [
          {
            nameAr: 'صحة القطعان',
            descriptionAr: 'تشخيص الأمراض والوقاية منها',
            leaves: [
              { nameAr: 'أمراض الدواجن' },
              { nameAr: 'التحصين والمناعة' },
              { nameAr: 'التشريح المرضي للدواجن' },
              { nameAr: 'الأمان الحيوي للمزارع', courseSlug: 'biosecurity-fundamentals' },
            ],
          },
          {
            nameAr: 'إنتاج التسمين',
            descriptionAr: 'إدارة دورة التسمين بكفاءة',
            leaves: [
              { nameAr: 'إدارة مزارع التسمين', courseSlug: 'poultry-farm-management' },
              { nameAr: 'التهوية والتحكم البيئي' },
              { nameAr: 'كفاءة التحويل الغذائي' },
            ],
          },
          {
            nameAr: 'البيض والأمهات',
            descriptionAr: 'إنتاج البيض والتفريخ',
            leaves: [
              { nameAr: 'إدارة الأمهات' },
              { nameAr: 'إدارة المفرخات' },
              { nameAr: 'إنتاج بيض المائدة' },
            ],
          },
        ],
      },
      {
        slug: 'nutrition-genetics',
        nameAr: 'التغذية والوراثة والتناسل',
        descriptionAr: 'علوم الإنتاج الحيواني التي ترفع الكفاءة',
        weightsCode: 'p2l1d1',
        speciesCode: '',
        subfields: [
          {
            nameAr: 'التغذية',
            descriptionAr: 'صياغة العلائق وجودتها',
            leaves: [
              { nameAr: 'صياغة العلائق', courseSlug: 'poultry-feed-formulation' },
              { nameAr: 'إضافات الأعلاف وبدائلها' },
              { nameAr: 'جودة الأعلاف والمواد الخام' },
              { nameAr: 'تصنيع الأعلاف' },
            ],
          },
          {
            nameAr: 'الوراثة والتربية',
            descriptionAr: 'تحسين السلالات بالانتخاب',
            leaves: [{ nameAr: 'الوراثة الكمية' }, { nameAr: 'الانتخاب الجينومي' }, { nameAr: 'برامج التربية' }],
          },
        ],
      },
      {
        slug: 'animal-health-industry',
        nameAr: 'صناعة الصحة الحيوانية',
        descriptionAr: 'الشركات التي تصنّع وتبيع وتسجّل الدواء والعلف',
        weightsCode: 'm2c1q1',
        speciesCode: '',
        subfields: [
          {
            nameAr: 'المبيعات والتسويق',
            descriptionAr: 'علاقات السوق والموزعين',
            leaves: [
              { nameAr: 'مبيعات الأدوية البيطرية', courseSlug: 'vet-marketing-strategies' },
              { nameAr: 'التسويق البيطري', courseSlug: 'vet-marketing-strategies' },
              { nameAr: 'إدارة الموزعين والحسابات' },
            ],
          },
          {
            nameAr: 'الدعم الفني',
            descriptionAr: 'حلقة الوصل بين المنتج والعميل',
            leaves: [{ nameAr: 'الدعم الفني الميداني' }, { nameAr: 'التدريب وتثقيف العملاء' }],
          },
        ],
      },
      {
        slug: 'agribusiness-management',
        nameAr: 'إدارة الأعمال والتقنية الزراعية',
        descriptionAr: 'إدارة المشروعات والبيانات وريادة الأعمال',
        weightsCode: 'd2p1m1',
        speciesCode: '',
        subfields: [
          {
            nameAr: 'إدارة المزارع',
            descriptionAr: 'تشغيل مالي وإداري ناجح',
            leaves: [
              { nameAr: 'إدارة المزارع', courseSlug: 'poultry-farm-management' },
              { nameAr: 'الإدارة المالية للمزرعة' },
              { nameAr: 'دراسة الجدوى وخطة العمل' },
            ],
          },
          {
            nameAr: 'التقنيات الذكية',
            descriptionAr: 'بيانات وأتمتة وحساسات',
            leaves: [{ nameAr: 'الزراعة الدقيقة' }, { nameAr: 'تحليل بيانات المزارع' }],
          },
        ],
      },
      {
        slug: 'pets-equine',
        nameAr: 'الحيوانات الأليفة والخيول',
        descriptionAr: 'تشخيص وعلاج الكلاب والقطط والخيول والحيوانات الغريبة',
        weightsCode: 'c2',
        speciesCode: 't',
        subfields: [
          {
            nameAr: 'الباطنة والأورام',
            descriptionAr: 'تشخيص الأمراض الداخلية وعلاجها',
            leaves: [{ nameAr: 'القلب والأوعية' }, { nameAr: 'الجهاز الهضمي والكلى' }],
          },
          {
            nameAr: 'الجراحة والتخدير',
            descriptionAr: 'غرف العمليات ورعاية ما حول الجراحة',
            leaves: [{ nameAr: 'جراحة الأنسجة الرخوة' }, { nameAr: 'جراحة العظام والمفاصل' }],
          },
        ],
      },
      {
        slug: 'cattle-ruminants',
        nameAr: 'الماشية والمجترات',
        descriptionAr: 'صحة وإنتاج الأبقار والأغنام',
        weightsCode: 'p2c1',
        speciesCode: 'r',
        subfields: [
          {
            nameAr: 'الأبقار',
            descriptionAr: 'ألبان ولحوم وعجول',
            leaves: [{ nameAr: 'صحة قطعان الألبان' }, { nameAr: 'إنتاج اللحم' }, { nameAr: 'تربية العجول' }],
          },
        ],
      },
      {
        slug: 'aquaculture',
        nameAr: 'الأسماك والاستزراع المائي',
        descriptionAr: 'صحة وإنتاج الأسماك والروبيان',
        weightsCode: 'p2l1',
        speciesCode: 'f',
        subfields: [
          {
            nameAr: 'صحة الأحياء المائية',
            descriptionAr: 'أمراض الأسماك وتشخيصها',
            leaves: [{ nameAr: 'أمراض الأسماك' }, { nameAr: 'الأمان الحيوي للمزارع السمكية' }],
          },
        ],
      },
      {
        slug: 'lab-research',
        nameAr: 'المعمل والبحث العلمي',
        descriptionAr: 'التشخيص والتجارب وراء الكواليس',
        weightsCode: 'l2c1',
        speciesCode: '',
        subfields: [
          {
            nameAr: 'الميكروبيولوجيا والمناعة',
            descriptionAr: 'الكائنات الدقيقة والمناعة واللقاحات',
            leaves: [{ nameAr: 'البكتيريا والفطريات' }, { nameAr: 'المناعة واللقاحات' }],
          },
        ],
      },
      {
        slug: 'food-safety-public-health',
        nameAr: 'الصحة العامة وسلامة الغذاء',
        descriptionAr: 'حماية الإنسان والحيوان معًا (الصحة الواحدة)',
        weightsCode: 'q2l1d1',
        speciesCode: '',
        subfields: [
          {
            nameAr: 'سلامة الغذاء',
            descriptionAr: 'من المزرعة إلى المائدة',
            leaves: [{ nameAr: 'تفتيش اللحوم والمجازر' }, { nameAr: 'HACCP وأيزو 22000' }],
          },
        ],
      },
      {
        slug: 'factories-food-processing',
        nameAr: 'المصانع والتصنيع الغذائي',
        descriptionAr: 'تشغيل مصانع الأعلاف واللحوم والألبان والبيض',
        weightsCode: 'k2q2p1',
        speciesCode: '',
        subfields: [
          {
            nameAr: 'مصانع الأعلاف',
            descriptionAr: 'إنتاج علف ثابت الجودة',
            leaves: [{ nameAr: 'تشغيل مصنع الأعلاف' }, { nameAr: 'ضبط جودة التصنيع' }],
          },
        ],
      },
      {
        slug: 'corporate-management',
        nameAr: 'الإدارة والأعمال المؤسسية',
        descriptionAr: 'قيادة الشركات وأرقامها وفرقها',
        weightsCode: 'b2d2m1',
        speciesCode: '',
        subfields: [
          {
            nameAr: 'المبيعات والحسابات',
            descriptionAr: 'بيع للشركات وإدارة العملاء الكبار',
            leaves: [{ nameAr: 'مبيعات الشركات B2B' }, { nameAr: 'إدارة الحسابات الرئيسية' }],
          },
        ],
      },
      {
        slug: 'supply-chain-trade',
        nameAr: 'سلاسل الإمداد والتجارة',
        descriptionAr: 'من المورّد للعميل وللتصدير',
        weightsCode: 's2m1d1',
        speciesCode: '',
        subfields: [
          {
            nameAr: 'اللوجستيات والتصدير',
            descriptionAr: 'نقل وتصدير وتخطيط',
            leaves: [{ nameAr: 'النقل المبرد' }, { nameAr: 'التصدير والجمارك' }],
          },
        ],
      },
    ];

    let dOrder = 1;
    for (const dom of domainsSeed) {
      await prisma.specializationDomain.create({
        data: {
          slug: dom.slug,
          nameAr: dom.nameAr,
          descriptionAr: dom.descriptionAr,
          weightsCode: dom.weightsCode,
          speciesCode: dom.speciesCode,
          sortOrder: dOrder++,
          subfields: {
            create: dom.subfields.map((sf, sIdx) => ({
              nameAr: sf.nameAr,
              descriptionAr: sf.descriptionAr,
              sortOrder: sIdx + 1,
              leaves: {
                create: sf.leaves.map((lf, lIdx) => ({
                  nameAr: lf.nameAr,
                  sortOrder: lIdx + 1,
                  mappedCourseId: lf.courseSlug ? coursesBySlug[lf.courseSlug] : undefined,
                })),
              },
            })),
          },
        },
      });
    }
  }

  // Ensure every seeded course has default community settings
  for (const cId of Object.values(coursesBySlug)) {
    await prisma.courseCommunitySettings.upsert({
      where: { courseId: cId },
      update: {},
      create: {
        courseId: cId,
        isEnabled: true,
        adminDisabled: false,
        allowStudentDiscussions: true,
      },
    });
  }

  // Enroll demo student in featured courses and seed starter community posts idempotently
  const farmCourseId = coursesBySlug['poultry-farm-management'];
  const bioCourseId = coursesBySlug['biosecurity-fundamentals'];
  for (const cid of [farmCourseId, bioCourseId].filter(Boolean)) {
    await prisma.courseEnrollment.upsert({
      where: { userId_courseId: { userId: demoStudent.id, courseId: cid } },
      update: {},
      create: {
        userId: demoStudent.id,
        courseId: cid,
        source: 'SEED',
      },
    });
  }

  if (farmCourseId && (await prisma.communityPost.count()) === 0) {
    const farmCourse = await prisma.course.findUnique({
      where: { id: farmCourseId },
      include: {
        publishedVersion: {
          include: { sections: { orderBy: { sortOrder: 'asc' }, include: { lessons: { orderBy: { sortOrder: 'asc' } } } } },
        },
      },
    });
    const firstLesson = farmCourse?.publishedVersion?.sections?.[0]?.lessons?.[0];
    const secondLesson = farmCourse?.publishedVersion?.sections?.[0]?.lessons?.[1];

    await prisma.communityPost.create({
      data: {
        courseId: farmCourseId,
        authorId: instructors[0].id,
        type: 'ANNOUNCEMENT',
        title: 'مرحبًا بكم في مجتمع كورس إدارة مزارع الدواجن الحديثة',
        body: 'يمكنكم هنا طرح جميع الأسئلة المتعلقة بإدارة العنابر والتهوية وحساب مؤشرات الأداء، كما يمكنكم ربط أي سؤال بدقيقة محددة داخل الدرس.',
        isPinned: true,
      },
    });

    const answeredPost = await prisma.communityPost.create({
      data: {
        courseId: farmCourseId,
        lessonId: firstLesson?.id ?? null,
        lessonStableKey: firstLesson?.stableKey ?? null,
        lessonTitleSnapshot: firstLesson?.titleAr ?? null,
        authorId: demoStudent.id,
        type: 'QUESTION',
        title: 'ما أفضل درجة حرارة لفرشة التسمين قبل وصول الكتكوت؟',
        body: 'هل الأفضل تشغيل الدفايات قبل الوصول بـ ٢٤ ساعة لضمان وصول حرارة الأرضية إلى ٣١ مئوية؟',
        videoTimestampSeconds: firstLesson ? 180 : null,
        isAnswered: true,
        commentCount: 1,
        firstInstructorReplyAt: new Date(),
      },
    });

    const acceptedReply = await prisma.communityComment.create({
      data: {
        postId: answeredPost.id,
        authorId: instructors[0].id,
        body: 'نعم، يفضل التدفئة المسبقة قبل وصول الكتاكيت بـ ٢٤ ساعة في الشتاء و١٢ ساعة في الصيف للتأكد من تدفئة الفرشة نفسها وليس الهواء فقط.',
      },
    });

    await prisma.communityPost.update({
      where: { id: answeredPost.id },
      data: { acceptedCommentId: acceptedReply.id },
    });

    const openQuestion = await prisma.communityPost.create({
      data: {
        courseId: farmCourseId,
        lessonId: secondLesson?.id ?? null,
        lessonStableKey: secondLesson?.stableKey ?? null,
        lessonTitleSnapshot: secondLesson?.titleAr ?? null,
        authorId: demoStudent.id,
        type: 'QUESTION',
        title: 'نسبة امتلاء الحوصلة المثالية عند ٢٤ ساعة',
        body: 'إذا كانت نسبة الامتلاء ٩٠٪ بدلًا من ٩٥٪ ما أهم نقطة يجب مراجعتها فورًا في توزيع السقايات؟',
        videoTimestampSeconds: secondLesson ? 210 : null,
      },
    });

    await prisma.notification.create({
      data: {
        userId: demoStudent.id,
        type: 'COMMUNITY_ACCEPTED_ANSWER',
        titleAr: 'تم اعتماد إجابة لسؤالك',
        bodyAr: 'اعتمد المدرب إجابة على سؤالك في كورس إدارة مزارع الدواجن الحديثة',
        actionUrl: `/learn/poultry-farm-management?lesson=${firstLesson?.id ?? ''}&question=${answeredPost.id}`,
        dedupKey: `seed_accepted_${answeredPost.id}`,
        courseId: farmCourseId,
        postId: answeredPost.id,
        commentId: acceptedReply.id,
        lessonId: firstLesson?.id ?? null,
      },
    });

    await prisma.notification.create({
      data: {
        userId: instructors[0].id,
        type: 'COMMUNITY_NEW_LESSON_QUESTION',
        titleAr: 'سؤال جديد على درس في كورسك',
        bodyAr: `طرح ${demoStudent.fullName} سؤالاً جديدًا على درس "${secondLesson?.titleAr ?? ''}"`,
        actionUrl: `/learn/poultry-farm-management?lesson=${secondLesson?.id ?? ''}&t=210&question=${openQuestion.id}`,
        dedupKey: `seed_new_q_${openQuestion.id}`,
        courseId: farmCourseId,
        postId: openQuestion.id,
        lessonId: secondLesson?.id ?? null,
      },
    });
  }

  // 9. Seed Published Offline Course Events (Admin-created, standalone Paymob ticket price)
  const existingEventsCount = await prisma.offlineEvent.count();
  if (existingEventsCount === 0) {
    const nextMonth = new Date(Date.now() + 21 * 24 * 60 * 60 * 1000);
    nextMonth.setHours(10, 0, 0, 0);
    const nextMonthEnd = new Date(nextMonth.getTime() + 6 * 60 * 60 * 1000);

    const followingMonth = new Date(Date.now() + 40 * 24 * 60 * 60 * 1000);
    followingMonth.setHours(9, 30, 0, 0);
    const followingMonthEnd = new Date(followingMonth.getTime() + 7 * 60 * 60 * 1000);

    await prisma.offlineEvent.upsert({
      where: { slug: 'poultry-ventilation-bootcamp-cairo' },
      update: {},
      create: {
        slug: 'poultry-ventilation-bootcamp-cairo',
        titleAr: 'المعسكر الميداني لإدارة عنابر التسمين وتقنيات التهوية الحديثة (أوفلاين)',
        titleEn: 'Broiler House Ventilation & Operations Field Bootcamp',
        subtitleAr: 'يوم تدريبي عملي مكثف داخل مزرعة نموذجية + شهادة حضور معتمدة',
        subtitleEn: 'Intensive on-farm training day with verified attendance certificate',
        descriptionAr:
          'ورشة تدريبية حضورية متخصصة لخريجي الطب البيطري والزراعة ومديري المزارع، تتضمن تطبيقاً عملياً على ضبط لوحات التهوية الدنيا والانتقالية والنفقية، وقياس سرعة الهواء والرطوبة والأمونيا ميدانياً.',
        descriptionEn:
          'Hands-on field workshop calibrating minimum, transitional, and tunnel ventilation controllers alongside airspeed and ammonia readings.',
        thumbnailUrl: '/images/brand/course-farm-management.webp',
        categoryLabelAr: 'تدريب ميداني',
        categoryLabelEn: 'Field Bootcamp',
        cityAr: 'القاهرة',
        cityEn: 'Cairo',
        venueNameAr: 'مركز بوصلة للتدريب التطبيقي — مدينة نصر + زيارة مزرعة العاشر',
        venueNameEn: 'BOSLA Applied Center — Nasr City + 10th of Ramadan Farm Visit',
        venueAddressAr: 'شارع الطيران، الحي السابع، مدينة نصر، القاهرة',
        venueAddressEn: 'El-Tayaran St., District 7, Nasr City, Cairo',
        startsAt: nextMonth,
        endsAt: nextMonthEnd,
        priceCents: 125000,
        compareAtPriceCents: 165000,
        currency: 'EGP',
        capacity: 35,
        status: 'PUBLISHED',
        highlights: [
          'تطبيق عملي على ضبط حساسات الحرارة ولوحات التهوية والشفاطات',
          'دراسة حالة حقيقية لتشغيل دورة ٥٠ ألف طائر بدون فاقد حراري',
          'ملف تشغيل PDF وExcel لحسابات معامل التحويل واستهلاك المياه والعلف',
          'شهادة حضور عملية معتمدة من أكاديمية بوصلة',
        ],
        speakerNameAr: instructors[0]?.fullName || 'د. أحمد فوزي الشرقاوي',
        instructorId: instructors[0]?.id ?? null,
        createdById: admin.id,
        featuredOrder: 1,
      },
    });

    await prisma.offlineEvent.upsert({
      where: { slug: 'poultry-necropsy-biosecurity-workshop' },
      update: {},
      create: {
        slug: 'poultry-necropsy-biosecurity-workshop',
        titleAr: 'ورشة التشريح المرضي والأمان الحيوي الميداني للدواجن',
        titleEn: 'Poultry Necropsy & Field Biosecurity Workshop',
        subtitleAr: 'ورشة عمل حضورية في المعمل المرجعي لتفسير الآفات المرضية واتخاذ القرار العلاجي',
        subtitleEn: 'In-person lab workshop on post-mortem lesion interpretation and biosecurity auditing',
        descriptionAr:
          'تدريب عملي مباشر بالحضور الفعلي يغطي خطوات الصفة التشريحية السليمة (Post-Mortem)، والتمييز بين الأعراض التنفسية والمعوية الشائعة، وبناء خطة أمان حيوي متكاملة بالمزارع.',
        descriptionEn:
          'Practical diagnostic workshop covering structured post-mortem procedures, respiratory/enteric lesion review, and farm sanitation planning.',
        thumbnailUrl: '/images/brand/course-biosecurity.webp',
        categoryLabelAr: 'ورشة معملية حضورية',
        categoryLabelEn: 'In-Person Lab Workshop',
        cityAr: 'الجيزة',
        cityEn: 'Giza',
        venueNameAr: 'قاعة المؤتمرات العلمية — السادس من أكتوبر',
        venueNameEn: 'Scientific Conference Hall — 6th of October',
        venueAddressAr: 'المحور المركزي، مدينة ٦ أكتوبر، الجيزة',
        venueAddressEn: 'Central Axis, 6th of October City, Giza',
        startsAt: followingMonth,
        endsAt: followingMonthEnd,
        priceCents: 85000,
        compareAtPriceCents: 110000,
        currency: 'EGP',
        capacity: 25,
        status: 'PUBLISHED',
        highlights: [
          'تطبيق خطوات التشريح المرضي السليم وتدوين الملاحظات الميدانية',
          'ورشة قراءة وتقييم تيترات الأجسام المناعية وبرامج التحصين',
          'تقييم مخاطر الأمان الحيوي وتجهيز جدول التطهير بالمزارع',
        ],
        speakerNameAr: instructors[1]?.fullName || instructors[0]?.fullName || 'فريق خبراء بوصلة',
        instructorId: instructors[1]?.id ?? instructors[0]?.id ?? null,
        createdById: admin.id,
        featuredOrder: 2,
      },
    });
  }

  // 10. Standalone Prices, Multi-Instructor Revenue Shares, Financial Accounts, Linked Reviews & Subscriber Quora Q&A
  const coursePricingMap: Record<
    string,
    { priceCents: number; compareAtPriceCents: number | null; includedInMembership: boolean }
  > = {
    'poultry-farm-management': { priceCents: 45000, compareAtPriceCents: 65000, includedInMembership: true },
    'poultry-feed-formulation': { priceCents: 65000, compareAtPriceCents: 90000, includedInMembership: true },
    'biosecurity-fundamentals': { priceCents: 0, compareAtPriceCents: null, includedInMembership: true },
    'vet-marketing-strategies': { priceCents: 50000, compareAtPriceCents: 75000, includedInMembership: true },
  };

  for (const [slug, cfg] of Object.entries(coursePricingMap)) {
    const cid = coursesBySlug[slug];
    if (cid) {
      await prisma.course.update({
        where: { id: cid },
        data: {
          priceCents: cfg.priceCents,
          compareAtPriceCents: cfg.compareAtPriceCents,
          includedInMembership: cfg.includedInMembership,
          allowIndividualPurchase: !coursePricingMap[slug] || cfg.priceCents > 0,
        },
      });
    }
  }

  // Ensure every course, path, and diploma has an independent ProgramFinancialAccount
  for (const [slug, cid] of Object.entries(coursesBySlug)) {
    await prisma.programFinancialAccount.upsert({
      where: { courseId: cid },
      update: {},
      create: {
        accountCode: `PRG-CRS-${slug.slice(0, 12).toUpperCase()}`,
        targetType: 'COURSE',
        courseId: cid,
      },
    });
  }
  await prisma.programFinancialAccount.upsert({
    where: { learningPathId: poultryPath.id },
    update: {},
    create: {
      accountCode: 'PRG-PTH-POULTRY',
      targetType: 'LEARNING_PATH',
      learningPathId: poultryPath.id,
    },
  });
  await prisma.programFinancialAccount.upsert({
    where: { learningPathId: vetCareerPath.id },
    update: {},
    create: {
      accountCode: 'PRG-PTH-VETMKT',
      targetType: 'LEARNING_PATH',
      learningPathId: vetCareerPath.id,
    },
  });
  await prisma.programFinancialAccount.upsert({
    where: { diplomaId: poultryDiploma.id },
    update: {},
    create: {
      accountCode: 'PRG-DIP-POULTRY',
      targetType: 'DIPLOMA',
      diplomaId: poultryDiploma.id,
    },
  });
  await prisma.programFinancialAccount.upsert({
    where: { diplomaId: mktDiploma.id },
    update: {},
    create: {
      accountCode: 'PRG-DIP-VETMKT',
      targetType: 'DIPLOMA',
      diplomaId: mktDiploma.id,
    },
  });

  // Ensure every instructor has an independent InstructorFinancialAccount
  for (let i = 0; i < instructors.length; i++) {
    const inst = instructors[i];
    await prisma.instructorFinancialAccount.upsert({
      where: { instructorId_currency: { instructorId: inst.id, currency: 'EGP' } },
      update: {},
      create: {
        accountCode: `INS-ACC-${String(i + 1).padStart(3, '0')}`,
        instructorId: inst.id,
      },
    });
  }

  // Multi-Instructor Assignments with Admin-defined revenue share percentages
  if ((await prisma.programInstructorAssignment.count()) === 0) {
    const assignmentsSeed = [
      {
        instructorId: instructors[0].id,
        targetType: 'COURSE' as const,
        courseId: coursesBySlug['poultry-farm-management'],
        roleTitleAr: 'مدرب رئيسي',
        revenueSharePercent: 35,
        isPrimary: true,
      },
      {
        instructorId: instructors[5].id,
        targetType: 'COURSE' as const,
        courseId: coursesBySlug['poultry-farm-management'],
        roleTitleAr: 'مدرب مشارك — التهوية والتحكم البيئي',
        revenueSharePercent: 15,
        isPrimary: false,
      },
      {
        instructorId: instructors[1].id,
        targetType: 'COURSE' as const,
        courseId: coursesBySlug['poultry-feed-formulation'],
        roleTitleAr: 'مدرب رئيسي',
        revenueSharePercent: 40,
        isPrimary: true,
      },
      {
        instructorId: instructors[0].id,
        targetType: 'COURSE' as const,
        courseId: coursesBySlug['poultry-feed-formulation'],
        roleTitleAr: 'مدرب مشارك — اقتصاديات التحويل',
        revenueSharePercent: 15,
        isPrimary: false,
      },
      {
        instructorId: instructors[2].id,
        targetType: 'COURSE' as const,
        courseId: coursesBySlug['biosecurity-fundamentals'],
        roleTitleAr: 'مدرب رئيسي',
        revenueSharePercent: 30,
        isPrimary: true,
      },
      {
        instructorId: instructors[3].id,
        targetType: 'COURSE' as const,
        courseId: coursesBySlug['vet-marketing-strategies'],
        roleTitleAr: 'مدرب رئيسي',
        revenueSharePercent: 40,
        isPrimary: true,
      },
      {
        instructorId: instructors[0].id,
        targetType: 'DIPLOMA' as const,
        diplomaId: poultryDiploma.id,
        roleTitleAr: 'مشرف الدبلومة والمدرب الرئيسي',
        revenueSharePercent: 25,
        isPrimary: true,
      },
      {
        instructorId: instructors[1].id,
        targetType: 'DIPLOMA' as const,
        diplomaId: poultryDiploma.id,
        roleTitleAr: 'مدرب مشارك — وحدة التغذية والعلائق',
        revenueSharePercent: 20,
        isPrimary: false,
      },
    ];

    for (const a of assignmentsSeed) {
      await prisma.programInstructorAssignment.create({
        data: {
          ...a,
          assignedById: admin.id,
        },
      });
    }
  }

  // Dual-linked Course + Instructor Reviews
  if (farmCourseId) {
    await prisma.courseReview.upsert({
      where: { courseId_userId: { courseId: farmCourseId, userId: demoStudent.id } },
      update: {
        instructorId: instructors[0].id,
        instructorRating: 5,
      },
      create: {
        courseId: farmCourseId,
        instructorId: instructors[0].id,
        userId: demoStudent.id,
        rating: 5,
        instructorRating: 5,
        commentAr: 'شرح تطبيقي ممتاز من د/ الحسيني داود مع أمثلة واقعية لحسابات FCR والتهوية في العنابر المصرية.',
        isPublished: true,
      },
    });
  }

  // Seed initial Quora-style Subscriber Q&A Community questions
  if ((await prisma.subscriberQuestion.count()) === 0) {
    const q1 = await prisma.subscriberQuestion.create({
      data: {
        authorId: demoStudent.id,
        topicAr: 'إدارة مزارع الدواجن',
        titleAr: 'كيف أوازن بين التهوية الدنيا وتكلفة التدفئة في الأسبوع الأول من عمر الكتكوت شتاءً؟',
        bodyAr:
          'عند تشغيل الشفاطات بنظام التايمر للتخلص من الأمونيا والرطوبة في الشتاء تزيد ساعات عمل الدفايات. ما المعادلة العملية لضبط زمن التشغيل دون إهدار الغاز أو تعريض الكتاكيت لتيار بارد؟',
        courseId: farmCourseId ?? null,
        upvoteCount: 6,
        answerCount: 1,
        isResolved: true,
      },
    });

    const a1 = await prisma.subscriberAnswer.create({
      data: {
        questionId: q1.id,
        authorId: instructors[0].id,
        bodyAr:
          'القاعدة الذهبية في الأسبوع الأول هي الحفاظ على الرطوبة النسبية بين 50% و65% وتركيز ثاني أكسيد الكربون أقل من 3000 جزء في المليون. اضبط دورة التايمر على 5 دقائق (مثلاً 45 ثانية تشغيل و255 ثانية إيقاف) مع التأكد من أن ضغط الاستاتيك يوجه الهواء لأعلى السقف ليمتزج بالهواء الدافئ قبل نزوله لمستوى الطائر.',
        upvoteCount: 9,
      },
    });

    await prisma.subscriberQuestion.update({
      where: { id: q1.id },
      data: { acceptedAnswerId: a1.id },
    });

    await prisma.subscriberQuestion.create({
      data: {
        authorId: demoStudent.id,
        topicAr: 'التغذية وصياغة العلائق',
        titleAr: 'ما البدائل الاقتصادية الآمنة عند ارتفاع أسعار كسب فول الصويا 46% في السوق المحلي؟',
        bodyAr:
          'نبحث عن بدائل جزئية في علائق النامي والناهي تحافظ على معامل التحويل الغذائي وتوازن الأحماض الأمينية المهضومة (اللايسين والميثيونين).',
        courseId: coursesBySlug['poultry-feed-formulation'] ?? null,
        upvoteCount: 4,
        answerCount: 0,
        isResolved: false,
      },
    });
  }

  const { seedEnterpriseData } = await import('./seed-enterprise');
  await seedEnterpriseData(prisma, {
    adminId: admin.id,
    instructorIds: instructors.map((i) => i.id),
    demoStudentId: demoStudent.id,
    coursesBySlug,
  });

  console.log('Seed complete! Admin:', admin.phoneE164, 'Student:', demoStudent.phoneE164);
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
