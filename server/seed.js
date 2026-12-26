/**
 * Seed script — creates platform courses, admin user, scenario test users, and full curriculums.
 * Run: npm run seed
 */
require('dotenv').config();
const crypto = require('crypto');
const mongoose = require('mongoose');
const User = require('./models/User');
const Profile = require('./models/Profile');
const Course = require('./models/Course');
const Card = require('./models/Card');
const Repository = require('./models/Repository');
const RepoFile = require('./models/RepoFile');

const isProd = process.env.NODE_ENV === 'production';
const isForced = process.argv.includes('--force');

if (isProd && !isForced) {
  console.error('🚫 Seed script blocked in production mode.');
  console.error('   If you really need to seed, use: npm run seed -- --force');
  process.exit(1);
}

function generateSecurePassword() {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*';
  let pwd = '';
  const bytes = crypto.randomBytes(16);
  for (let i = 0; i < 16; i++) {
    pwd += chars[bytes[i] % chars.length];
  }
  return pwd.slice(0, 12) + 'A1!x';
}

const adminPassword = isProd ? generateSecurePassword() : 'Admin@123A';
const studentPassword = isProd ? generateSecurePassword() : 'Student@123A';
const androidStudentPassword = isProd ? generateSecurePassword() : 'Android@123A';
const dualStudentPassword = isProd ? generateSecurePassword() : 'Dual@123A';

// ── COURSES ──────────────────────────────────────────────────
const PLATFORM_COURSES = [
  {
    courseId: 'windows',
    trackId: 'WIN-OFFSEC-01',
    title: 'Windows Offensive Security Development',
    shortTitle: 'Windows OffSec',
    description: 'Core curriculum covering Windows Internals, Privilege Escalation, Active Directory Attacks, and Weaponization.',
    category: 'OS Internals & Evasion',
    icon: '🪟',
    accentColor: '#06b6d4',
    level: 'Intermediate',
    order: 1,
    isActive: true,
  },
  {
    courseId: 'android',
    trackId: 'AND-OFFSEC-01',
    title: 'Android Offensive Security Development',
    shortTitle: 'Android OffSec',
    description: 'Advanced Android malware engineering, ART/Dalvik internals, native ARM64 exploitation, Frida dynamic instrumentation, Binder IPC abuse, and root evasion.',
    category: 'Mobile & ARM Exploitation',
    icon: '🤖',
    accentColor: '#10b981',
    level: 'Advanced',
    order: 2,
    isActive: true,
  },
];

// ── WINDOWS CURRICULUM CARDS ─────────────────────────────────
const WINDOWS_CARDS = [
  {
    title: 'Windows Privilege Escalation',
    description: 'Learn kernel exploits, token impersonation, and UAC bypass techniques to escalate privileges on Windows systems.',
    serialNumber: 'WIN-MOD-001',
    complexity: 'Hard',
    section: 'modules',
    courseId: 'windows',
    githubUrl: 'https://github.com/your-org/win-privesc',
  },
  {
    title: 'Windows Enumeration Basics',
    description: 'Master the fundamentals of Windows enumeration including user, group, network, and service discovery.',
    serialNumber: 'WIN-MOD-002',
    complexity: 'Basics',
    section: 'modules',
    courseId: 'windows',
    githubUrl: 'https://github.com/your-org/win-enum',
  },
  {
    title: 'Active Directory Attacks',
    description: 'Explore Kerberoasting, AS-REP roasting, DCSync, and Golden Ticket attacks against Active Directory environments.',
    serialNumber: 'WIN-MOD-003',
    complexity: 'Hard',
    section: 'modules',
    courseId: 'windows',
    githubUrl: 'https://github.com/your-org/ad-attacks',
  },
  {
    title: 'Persistence Mechanisms',
    description: 'Understand registry-based persistence, scheduled tasks, DLL hijacking, and service abuse on Windows.',
    serialNumber: 'WIN-MOD-004',
    complexity: 'Medium',
    section: 'modules',
    courseId: 'windows',
    githubUrl: 'https://github.com/your-org/win-persistence',
  },
  {
    title: 'PowerShell for Offensive Security',
    description: 'Learn to weaponize PowerShell for reconnaissance, exploitation, and post-exploitation tasks.',
    serialNumber: 'WIN-MOD-005',
    complexity: 'Medium',
    section: 'modules',
    courseId: 'windows',
    githubUrl: 'https://github.com/your-org/powershell-offsec',
  },
  {
    title: 'Keylogger Development',
    description: 'Build a stealthy keylogger from scratch targeting Windows APIs and learn defense evasion techniques.',
    serialNumber: 'WIN-PRJ-001',
    complexity: 'Medium',
    section: 'projects',
    courseId: 'windows',
    githubUrl: 'https://github.com/your-org/keylogger-project',
  },
  {
    title: 'Custom Reverse Shell',
    description: 'Develop an encrypted reverse shell with staging capabilities and AV evasion for Windows targets.',
    serialNumber: 'WIN-PRJ-002',
    complexity: 'Hard',
    section: 'projects',
    courseId: 'windows',
    githubUrl: 'https://github.com/your-org/reverse-shell',
  },
  {
    title: 'Process Injection Tool',
    description: 'Create a process injection framework supporting DLL injection, process hollowing, and APC injection.',
    serialNumber: 'WIN-PRJ-003',
    complexity: 'Hard',
    section: 'projects',
    courseId: 'windows',
    githubUrl: 'https://github.com/your-org/process-injection',
  },
  {
    title: 'Password Dumper',
    description: 'Build a credential harvesting tool that extracts passwords from Windows memory, browsers, and credential stores.',
    serialNumber: 'WIN-PRJ-004',
    complexity: 'Medium',
    section: 'projects',
    courseId: 'windows',
    githubUrl: 'https://github.com/your-org/pass-dumper',
  },
  {
    title: 'Fileless Malware PoC',
    description: 'Develop a proof-of-concept fileless malware that operates entirely in memory using LOLBins and PowerShell.',
    serialNumber: 'WIN-PRJ-005',
    complexity: 'Hard',
    section: 'projects',
    courseId: 'windows',
    githubUrl: 'https://github.com/your-org/fileless-poc',
  },
];

// ── ANDROID CURRICULUM CARDS ─────────────────────────────────
const ANDROID_CARDS = [
  {
    title: 'Android Architecture & ART Internals',
    description: 'Deep dive into Android OS stack, Zygote process creation, ART execution model, DEX bytecode format, and app sandboxing boundaries.',
    serialNumber: 'AND-MOD-001',
    complexity: 'Basics',
    section: 'modules',
    courseId: 'android',
    githubUrl: 'https://github.com/your-org/android-art-internals',
  },
  {
    title: 'APK Reverse Engineering & Smali Weaponization',
    description: 'Master APK decompilation, manifest auditing, tampering with Smali bytecode, re-signing packages, and bypassing app integrity checks.',
    serialNumber: 'AND-MOD-002',
    complexity: 'Basics',
    section: 'modules',
    courseId: 'android',
    githubUrl: 'https://github.com/your-org/android-smali-weaponization',
  },
  {
    title: 'Dynamic Instrumentation with Frida & Xposed',
    description: 'Write custom JavaScript/Python hooks for Frida to intercept cryptographic keys, bypass SSL pinning in runtime, and hook native methods.',
    serialNumber: 'AND-MOD-003',
    complexity: 'Medium',
    section: 'modules',
    courseId: 'android',
    githubUrl: 'https://github.com/your-org/android-frida-hooking',
  },
  {
    title: 'Binder IPC & Broadcast Hijacking',
    description: 'Analyze exported components, intent redirection vulnerabilities, pending intent tampering, and Binder IPC attack surfaces.',
    serialNumber: 'AND-MOD-004',
    complexity: 'Medium',
    section: 'modules',
    courseId: 'android',
    githubUrl: 'https://github.com/your-org/android-binder-ipc',
  },
  {
    title: 'ARM64 Native Shellcode & JNI Exploitation',
    description: 'Native development with Android NDK, crafting custom ARM64 shellcode, exploiting memory corruptions in JNI libraries, and ASLR/DEP bypasses.',
    serialNumber: 'AND-MOD-005',
    complexity: 'Hard',
    section: 'modules',
    courseId: 'android',
    githubUrl: 'https://github.com/your-org/android-arm64-exploitation',
  },
  {
    title: 'Android Rooting & Kernel Vulnerabilities',
    description: 'Examine SELinux domain transitions, privilege escalation to root via kernel vulnerabilities, and init service exploitation.',
    serialNumber: 'AND-MOD-006',
    complexity: 'Hard',
    section: 'modules',
    courseId: 'android',
    githubUrl: 'https://github.com/your-org/android-root-kernel',
  },
  {
    title: 'Stealth Android RAT & Command Service',
    description: 'Build a stealth Android background service leveraging Accessibility Service abuse, persistent foreground disguises, and remote C2 beaconing.',
    serialNumber: 'AND-PRJ-001',
    complexity: 'Medium',
    section: 'projects',
    courseId: 'android',
    githubUrl: 'https://github.com/your-org/android-stealth-rat',
  },
  {
    title: 'Automated Frida Hooking Toolkit',
    description: 'Develop an automated dynamic analysis and API monitoring harness that extracts cryptographic keys, tokens, and keystrokes in runtime.',
    serialNumber: 'AND-PRJ-002',
    complexity: 'Medium',
    section: 'projects',
    courseId: 'android',
    githubUrl: 'https://github.com/your-org/android-frida-toolkit',
  },
  {
    title: 'Native Shared Object Payload Injector',
    description: 'Construct a native .so shared library injector using ptrace to hijack running Android zygote child processes and inject code into target apps.',
    serialNumber: 'AND-PRJ-003',
    complexity: 'Hard',
    section: 'projects',
    courseId: 'android',
    githubUrl: 'https://github.com/your-org/android-so-injector',
  },
  {
    title: 'Android Rootkit & Evasion Framework',
    description: 'Create a Magisk/KernelSU root module that hides root binaries, bypasses Play Integrity / SafetyNet, and evades commercial anti-tamper engines.',
    serialNumber: 'AND-PRJ-004',
    complexity: 'Hard',
    section: 'projects',
    courseId: 'android',
    githubUrl: 'https://github.com/your-org/android-rootkit-evasion',
  },
  {
    title: 'Encrypted Android Dropper & Dynamic DEX Loader',
    description: 'Build an evasive stager that downloads an encrypted secondary DEX payload from C2, decrypts it in memory, and loads it via InMemoryDexClassLoader.',
    serialNumber: 'AND-PRJ-005',
    complexity: 'Hard',
    section: 'projects',
    courseId: 'android',
    githubUrl: 'https://github.com/your-org/android-encrypted-dropper',
  },
];

async function seed() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('✅ MongoDB connected');

    // Clear existing collections
    await User.deleteMany({});
    await Profile.deleteMany({});
    await Course.deleteMany({});
    await Card.deleteMany({});
    await Repository.deleteMany({});
    await RepoFile.deleteMany({});
    console.log('🗑️  Cleared existing database data');

    // 1. Create Courses
    await Course.insertMany(PLATFORM_COURSES);
    console.log(`📚 ${PLATFORM_COURSES.length} Courses initialized (Windows & Android)`);

    // 2. Create Administrator
    const adminUser = await User.create({
      username: 'admin',
      email: 'admin@malforge.io',
      password: adminPassword,
      role: 'admin',
      isActive: true,
      twoFactorEnabled: false,
      twoFactorSecret: null,
      activatedAt: new Date(),
    });

    await Profile.create({
      user: adminUser._id,
      fullName: 'Platform Lead Administrator',
      avatar: 'https://api.dicebear.com/7.x/bottts-neutral/svg?seed=admin',
      headline: 'MalForge Lead Security Instructor & Platform Admin',
      bio: 'Full-spectrum offensive security researcher. Overseeing Windows and Android exploitation curriculums and ranges.',
      contact: {
        organization: 'MalForge Academy HQ',
        location: 'Cyber Range',
        website: 'https://malforge.io',
        github: 'malforge-admin',
      },
      enrolledTracks: [
        {
          trackId: 'WIN-OFFSEC-01',
          courseId: 'windows',
          title: 'Windows Offensive Security Development',
          description: 'Core Windows malware engineering and internals.',
          status: 'Completed',
          level: 'Expert',
          enrolledAt: new Date(),
        },
        {
          trackId: 'AND-OFFSEC-01',
          courseId: 'android',
          title: 'Android Offensive Security Development',
          description: 'Advanced Android reverse engineering and ARM64 exploitation.',
          status: 'Completed',
          level: 'Expert',
          enrolledAt: new Date(),
        },
      ],
      preferences: {
        theme: 'dark',
        emailNotifications: true,
        securityAlerts: true,
        preferredLanguage: 'C/C++',
        experienceLevel: 'Red Teamer',
      },
    });

    // 3. Create Scenario 1 User: Windows Course Only
    const winStudent = await User.create({
      username: 'student',
      email: 'student@malforge.io',
      password: studentPassword,
      role: 'user',
      isActive: true,
      twoFactorEnabled: false,
      twoFactorSecret: null,
      activatedAt: new Date(),
      adminNotes: 'Scenario 1 Test User — Enrolled exclusively in Windows Offensive Security Course',
    });

    await Profile.create({
      user: winStudent._id,
      fullName: 'Windows Security Specialist',
      avatar: 'https://api.dicebear.com/7.x/bottts-neutral/svg?seed=student',
      headline: 'Windows Exploit Developer & Red Team Apprentice',
      bio: 'Focusing on Windows kernel mechanics, process injection, and active directory persistence.',
      contact: {
        organization: 'Cyber Defense Lab',
        location: 'Remote Lab',
        github: 'win-student',
      },
      enrolledTracks: [
        {
          trackId: 'WIN-OFFSEC-01',
          courseId: 'windows',
          title: 'Windows Offensive Security Development',
          description: 'Core Windows malware engineering and internals.',
          status: 'Active',
          level: 'Intermediate',
          enrolledAt: new Date(),
        },
      ],
      preferences: {
        theme: 'dark',
        preferredLanguage: 'C/C++',
        experienceLevel: 'Intermediate',
      },
    });

    // 4. Create Scenario 2 User: Android Course Only
    const androidStudent = await User.create({
      username: 'android_student',
      email: 'android_student@malforge.io',
      password: androidStudentPassword,
      role: 'user',
      isActive: true,
      twoFactorEnabled: false,
      twoFactorSecret: null,
      activatedAt: new Date(),
      adminNotes: 'Scenario 2 Test User — Enrolled exclusively in Android Offensive Security Course',
    });

    await Profile.create({
      user: androidStudent._id,
      fullName: 'Android Malware Researcher',
      avatar: 'https://api.dicebear.com/7.x/bottts-neutral/svg?seed=android_student',
      headline: 'Mobile Security Engineer & ARM64 Researcher',
      bio: 'Specializing in Android runtime instrumentation, Frida scripting, APK weaponization, and root evasion.',
      contact: {
        organization: 'Mobile Sec Lab',
        location: 'Remote Lab',
        github: 'android-student',
      },
      enrolledTracks: [
        {
          trackId: 'AND-OFFSEC-01',
          courseId: 'android',
          title: 'Android Offensive Security Development',
          description: 'Advanced Android reverse engineering and ARM64 exploitation.',
          status: 'Active',
          level: 'Intermediate',
          enrolledAt: new Date(),
        },
      ],
      preferences: {
        theme: 'dark',
        preferredLanguage: 'Java/Kotlin',
        experienceLevel: 'Intermediate',
      },
    });

    // 5. Create Scenario 3 User: Both Windows & Android Courses
    const dualStudent = await User.create({
      username: 'dual_student',
      email: 'dual_student@malforge.io',
      password: dualStudentPassword,
      role: 'user',
      isActive: true,
      twoFactorEnabled: false,
      twoFactorSecret: null,
      activatedAt: new Date(),
      adminNotes: 'Scenario 3 Test User — Enrolled in BOTH Windows and Android Offensive Security Courses',
    });

    await Profile.create({
      user: dualStudent._id,
      fullName: 'Full-Spectrum Red Teamer',
      avatar: 'https://api.dicebear.com/7.x/bottts-neutral/svg?seed=dual_student',
      headline: 'Cross-Platform Red Team Operator (Windows & Android)',
      bio: 'Dual-track operative actively developing tools for both Windows Active Directory targets and mobile Android environments.',
      contact: {
        organization: 'Apex Red Team',
        location: 'Global',
        github: 'dual-student',
      },
      enrolledTracks: [
        {
          trackId: 'WIN-OFFSEC-01',
          courseId: 'windows',
          title: 'Windows Offensive Security Development',
          description: 'Core Windows malware engineering and internals.',
          status: 'Active',
          level: 'Intermediate',
          enrolledAt: new Date(),
        },
        {
          trackId: 'AND-OFFSEC-01',
          courseId: 'android',
          title: 'Android Offensive Security Development',
          description: 'Advanced Android reverse engineering and ARM64 exploitation.',
          status: 'Active',
          level: 'Intermediate',
          enrolledAt: new Date(),
        },
      ],
      preferences: {
        theme: 'dark',
        preferredLanguage: 'C/C++',
        experienceLevel: 'Advanced',
      },
    });

    // 6. Insert All Cards
    await Card.insertMany([...WINDOWS_CARDS, ...ANDROID_CARDS]);
    console.log(`📇 Created ${WINDOWS_CARDS.length} Windows cards & ${ANDROID_CARDS.length} Android cards (Total: ${WINDOWS_CARDS.length + ANDROID_CARDS.length})`);

    // 7. Seed Quizzes for all Module Cards
    const { ensureAllModuleQuizzes } = require('./utils/quizSeeder');
    await ensureAllModuleQuizzes();
    console.log('📝 Seeded and validated quizzes for all curriculum modules (70% passing threshold, unlimited retries)');

    // Seed passed QuizAttempt for dualStudent on WIN-MOD-001
    const Quiz = require('./models/Quiz');
    const QuizAttempt = require('./models/QuizAttempt');
    const winMod1 = await Card.findOne({ serialNumber: 'WIN-MOD-001' });
    if (winMod1) {
      const quiz1 = await Quiz.findOne({ card: winMod1._id });
      if (quiz1) {
        await QuizAttempt.create({
          user: dualStudent._id,
          quiz: quiz1._id,
          card: winMod1._id,
          attemptNumber: 1,
          answers: [],
          totalQuestions: quiz1.questions.length,
          correctCount: quiz1.questions.length,
          score: 100,
          passingScore: 70,
          passed: true,
          completedAt: new Date(),
        });
      }
    }

    console.log('\n======================================================');
    console.log('🎉 MalForge LMS Database Seeded Successfully!');
    console.log('======================================================');
    console.log('1. Admin (Full Access):');
    console.log(`   ${adminUser.email} / ${adminPassword}`);
    console.log('\n2. Scenario 1 (Windows Course Only):');
    console.log(`   ${winStudent.email} / ${studentPassword}`);
    console.log('\n3. Scenario 2 (Android Course Only):');
    console.log(`   ${androidStudent.email} / ${androidStudentPassword}`);
    console.log('\n4. Scenario 3 (Both Courses Enrolled):');
    console.log(`   ${dualStudent.email} / ${dualStudentPassword}`);
    console.log('======================================================\n');

    process.exit(0);
  } catch (err) {
    console.error('❌ Seeding failed:', err);
    process.exit(1);
  }
}

seed();
