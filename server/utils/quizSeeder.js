'use strict';

const mongoose = require('mongoose');
const Quiz = require('../models/Quiz');
const Card = require('../models/Card');
const logger = require('./logger');

/**
 * Curated question bank for all standard Windows and Android modules.
 * Each module contains 5 rigorous, practical offensive security questions.
 */
const MODULE_QUIZ_TEMPLATES = {
  'WIN-MOD-001': {
    title: 'Windows Privilege Escalation Knowledge Assessment',
    description: 'Assess your understanding of kernel exploits, token impersonation privileges, UAC bypass techniques, and unquoted service path abuse.',
    questions: [
      {
        prompt: 'Which Windows user privilege is required to perform token impersonation using tools like SweetPotato or RottenPotato?',
        options: [
          'SeDebugPrivilege',
          'SeImpersonatePrivilege',
          'SeShutdownPrivilege',
          'SeBackupPrivilege',
        ],
        correctIndex: 1,
        explanation: 'SeImpersonatePrivilege (and SeAssignPrimaryTokenPrivilege) allows a service account to impersonate tokens of elevated accounts that authenticate to local RPC/COM endpoints (e.g. BITS or DCOM).',
      },
      {
        prompt: 'Why does an unquoted service path with spaces (e.g., C:\\Program Files\\My Service\\svc.exe) present a privilege escalation vector?',
        options: [
          'Windows automatically grants SYSTEM privileges to any executable in Program Files.',
          'The Service Control Manager tries parsing space-delimited prefixes (such as C:\\Program.exe) before reaching the full path.',
          'DLL search order hijacking automatically redirects service loading to the user desktop.',
          'The registry path is stored in HKEY_CURRENT_USER where low-privileged users have write access.',
        ],
        correctIndex: 1,
        explanation: 'When a service binary path containing spaces is not enclosed in quotation marks, the Windows Service Control Manager interprets spaces as argument delimiters, attempting to execute C:\\Program.exe, C:\\Program Files\\My.exe, and so forth in order.',
      },
      {
        prompt: 'Which registry hive and key commonly allows low-privileged users to achieve instant SYSTEM execution if configured improperly with "AlwaysInstallElevated"?',
        options: [
          'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\Installer AND HKCU\\SOFTWARE\\Policies\\Microsoft\\Windows\\Installer',
          'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Lsa\\AlwaysInstallElevated only',
          'HKCU\\Environment\\AlwaysInstallElevated',
          'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon\\SpecialAccounts',
        ],
        correctIndex: 0,
        explanation: 'For AlwaysInstallElevated to take effect, the DWORD value must be set to 1 in BOTH HKLM and HKCU. When enabled, any user can execute an MSI package with NT AUTHORITY\\SYSTEM privileges.',
      },
      {
        prompt: 'What mechanism allows auto-elevating binaries (such as fodhelper.exe or eventvwr.exe) to bypass User Account Control (UAC) without displaying a prompt?',
        options: [
          'They execute in Session 0 by default.',
          'They possess the "autoElevate" attribute in their embedded application manifest and are signed by Microsoft in a secure directory.',
          'They inject shellcode into lsass.exe before the UAC prompt renders.',
          'They disable the Windows Defender real-time monitoring engine on startup.',
        ],
        correctIndex: 1,
        explanation: 'Microsoft auto-elevating binaries contain <autoElevate>true</autoElevate> in their embedded XML manifests, are digitally signed by Microsoft, and reside in protected directories such as C:\\Windows\\System32.',
      },
      {
        prompt: 'When exploiting weak service permissions (e.g., via accesschk.exe), which specific permission allows an attacker to change the binary path to an arbitrary payload?',
        options: [
          'SERVICE_QUERY_STATUS',
          'SERVICE_CHANGE_CONFIG',
          'SERVICE_START only',
          'SERVICE_INTERROGATE',
        ],
        correctIndex: 1,
        explanation: 'SERVICE_CHANGE_CONFIG (or GENERIC_WRITE / SERVICE_ALL_ACCESS) permits modifying the binpath of a service (e.g., `sc config <svc> binpath="cmd.exe /c ..."`).',
      },
    ],
  },

  'WIN-MOD-002': {
    title: 'Windows Enumeration Basics Assessment',
    description: 'Verify your mastery of host reconnaissance, network interface discovery, domain trust enumeration, and local privilege audit commands.',
    questions: [
      {
        prompt: 'Which native command displays all current user privileges, group memberships, and integrity level in a Windows shell?',
        options: [
          'net user %username%',
          'whoami /all',
          'systeminfo /privs',
          'wmic useraccount get name,privileges',
        ],
        correctIndex: 1,
        explanation: '`whoami /all` returns the user SID, group SIDs, and all privileges (assigned and enabled/disabled) along with mandatory integrity level in one command.',
      },
      {
        prompt: 'How can an operator enumerate listening TCP ports and associated process IDs on Windows without third-party tools?',
        options: [
          'netstat -ano',
          'ipconfig /ports',
          'route print -v',
          'arp -a -all',
        ],
        correctIndex: 0,
        explanation: '`netstat -ano` displays all active connections and listening ports numerically (-n) alongside their owning Process ID (-o).',
      },
      {
        prompt: 'Which native command queries the status of the local firewall profile and rule configurations?',
        options: [
          'netsh advfirewall show allprofiles',
          'firewallctl status',
          'wmic firewall get state',
          'powershell Get-DefenseStatus',
        ],
        correctIndex: 0,
        explanation: '`netsh advfirewall show allprofiles` inspects the state of Domain, Private, and Public profiles to confirm whether inbound/outbound inspection is enabled.',
      },
      {
        prompt: 'What Windows directory typically stores saved credentials, PowerShell history, and DPAPI master keys for a specific user?',
        options: [
          'C:\\Windows\\System32\\Config',
          '%APPDATA% and %USERPROFILE%\\AppData\\Roaming\\Microsoft',
          'C:\\ProgramData\\Microsoft\\Crypto',
          'C:\\Windows\\Temp',
        ],
        correctIndex: 1,
        explanation: 'User roaming data and DPAPI keys reside in `%APPDATA%\\Microsoft\\Protect\\<SID>` and console history in `%APPDATA%\\Microsoft\\Windows\\PowerShell\\PSReadLine\\ConsoleHost_history.txt`.',
      },
      {
        prompt: 'Which command lists all installed hotfixes and operating system architecture details on a live Windows host?',
        options: [
          'systeminfo',
          'get-updates -list',
          'wmic syssummary',
          'driverquery /hotfix',
        ],
        correctIndex: 0,
        explanation: '`systeminfo` queries OS name, build, system architecture (x64/ARM64), domain membership, network adapters, and applied KB hotfixes.',
      },
    ],
  },

  'WIN-MOD-003': {
    title: 'Active Directory Attacks Assessment',
    description: 'Demonstrate your knowledge of Kerberos tickets, SPN targeting, AS-REP roasting, DCSync mechanics, and Golden Ticket creation.',
    questions: [
      {
        prompt: 'In Kerberoasting, why can any authenticated domain user request a Kerberos service ticket (TGS) for an account configured with a Service Principal Name (SPN)?',
        options: [
          'Service tickets are unsigned in Active Directory by default.',
          'The Kerberos Key Distribution Center (KDC) grants TGS requests to any valid domain user because the ticket is encrypted with the target service account password hash.',
          'Kerberoasting requires Domain Admin privileges to trigger.',
          'SPN accounts do not use passwords; they use public certificates.',
        ],
        correctIndex: 1,
        explanation: 'Active Directory allows any valid domain user to request a TGS for any valid SPN. The TGS payload is encrypted using the NTLM/AES key of the service account, permitting offline cracking.',
      },
      {
        prompt: 'What configuration flag on a domain user object exposes it to AS-REP Roasting without requiring any TGS requests?',
        options: [
          'ACCOUNTDISABLE',
          'DONT_REQ_PREAUTH (Do not require Kerberos preauthentication)',
          'PASSWD_NOTREQD',
          'TRUSTED_FOR_DELEGATION',
        ],
        correctIndex: 1,
        explanation: 'When "Do not require Kerberos preauthentication" is set (DONT_REQ_PREAUTH flag in userAccountControl), anyone can send an AS-REQ for that username and receive an AS-REP containing material encrypted with the user password hash.',
      },
      {
        prompt: 'Which protocol and API does a DCSync attack emulate to request replication data from a Domain Controller without executing code on it?',
        options: [
          'SMBv1 Named Pipes',
          'Directory Replication Service Remote Protocol (MS-DRSR via RPC)',
          'LDAP over SSL Search Paging',
          'Kerberos PKINIT Protocol',
        ],
        correctIndex: 1,
        explanation: 'DCSync uses MS-DRSR (Directory Replication Service Remote Protocol) via DsGetNCChanges RPC requests, pretending to be another domain controller synchronizing directory objects.',
      },
      {
        prompt: 'What cryptographic key is required to forge a Kerberos Ticket Granting Ticket (Golden Ticket)?',
        options: [
          'The Domain Admin NTLM password hash',
          'The KRBTGT account NTLM hash or AES-256 key',
          'The Primary Domain Controller machine account private key',
          'The Enterprise Admins group SID only',
        ],
        correctIndex: 1,
        explanation: 'A Golden Ticket is forged TGT encrypted and signed with the domain `krbtgt` account hash/AES key, allowing an attacker to specify arbitrary user SIDs and group memberships.',
      },
      {
        prompt: 'What is the primary difference between a Golden Ticket and a Silver Ticket?',
        options: [
          'A Golden Ticket is a TGT forged with the krbtgt key; a Silver Ticket is a TGS forged with a specific service account key.',
          'A Silver Ticket grants forest-wide domain administration; a Golden Ticket grants local workstation admin.',
          'A Silver Ticket communicates with the KDC; a Golden Ticket does not communicate with any DC.',
          'A Silver Ticket is generated using NTLMv1 challenge-response.',
        ],
        correctIndex: 0,
        explanation: 'A Golden Ticket targets the KRBTGT service and produces a TGT valid across the domain. A Silver Ticket targets an individual service (e.g. CIFS or HTTP) using the service account key and bypasses the KDC completely.',
      },
    ],
  },

  'WIN-MOD-004': {
    title: 'Persistence Mechanisms Assessment',
    description: 'Test your understanding of registry Run keys, scheduled tasks, DLL hijacking, and service-based persistence techniques.',
    questions: [
      {
        prompt: 'Which standard registry path establishes user-level persistence that executes every time the current user logs into Windows?',
        options: [
          'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
          'HKLM\\SYSTEM\\CurrentControlSet\\Services',
          'HKCR\\Directory\\Background\\shell',
          'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\ProfileList',
        ],
        correctIndex: 0,
        explanation: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run executes binaries in the security context of the logging-in user without requiring administrator privileges.',
      },
      {
        prompt: 'How does DLL Search Order Hijacking operate in Windows applications that do not use safe DLL loading?',
        options: [
          'It replaces system32 DLLs directly through kernel patching.',
          'An application searches the application directory before system directories, loading a malicious DLL with the expected name.',
          'It forces Windows Update to deliver custom unsigned dynamic libraries.',
          'It alters the PE header timestamp to force reload.',
        ],
        correctIndex: 1,
        explanation: 'By default, unless safe DLL search mode or explicit manifest pinning is used, Windows looks in the directory from which the application loaded before checking System32 or Path directories.',
      },
      {
        prompt: 'What native command creates a scheduled task that executes an executable under the NT AUTHORITY\\SYSTEM context on system boot?',
        options: [
          'schtasks /create /sc onstart /tn "UpdateCheck" /tr "C:\\payload.exe" /ru "SYSTEM"',
          'at 12:00 /every:M,T,W,Th,F "C:\\payload.exe"',
          'taskmgr /add /boot "C:\\payload.exe"',
          'sc create UpdateCheck binpath= "C:\\payload.exe"',
        ],
        correctIndex: 0,
        explanation: '`schtasks /create /sc onstart /tn "UpdateCheck" /tr "C:\\payload.exe" /ru "SYSTEM"` creates a task triggered on boot (/sc onstart) running with highest privileges (/ru "SYSTEM").',
      },
      {
        prompt: 'What is an "Image File Execution Options" (IFEO) debugger persistence technique?',
        options: [
          'Attaching WinDbg to explorer.exe via command line arguments',
          'Adding a "Debugger" registry value under HKLM\\...\\Image File Execution Options\\<binary.exe> that launches an alternative payload when that binary runs',
          'Recompiling the binary with debug symbols enabled',
          'Hooking the LoadImageNotifyRoutine kernel callback',
        ],
        correctIndex: 1,
        explanation: 'IFEO allows configuring a "Debugger" string under HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Image File Execution Options\\target.exe, launching the attacker executable whenever target.exe is invoked (e.g. sethc.exe for Sticky Keys persistence).',
      },
      {
        prompt: 'How can accessibility feature binaries on the login screen (such as sethc.exe or Utilman.exe) be weaponized for unauthenticated persistence?',
        options: [
          'By modifying their permissions to read-only',
          'By replacing them with cmd.exe, granting an interactive SYSTEM shell before user logon via 5 Shift presses or Win+U',
          'By disabling BitLocker encryption keys',
          'By sending an SMB broadcast to the logon screen',
        ],
        correctIndex: 1,
        explanation: 'Sticky Keys (sethc.exe) and Utility Manager (utilman.exe) run on the secure desktop under NT AUTHORITY\\SYSTEM. Replacing them with cmd.exe allows spawning a SYSTEM prompt prior to entering credentials.',
      },
    ],
  },

  'WIN-MOD-005': {
    title: 'PowerShell for Offensive Security Assessment',
    description: 'Verify your understanding of PowerShell execution policy bypasses, memory injection, AMSI patching, and stealth scripting.',
    questions: [
      {
        prompt: 'Is the PowerShell ExecutionPolicy considered a strict security boundary by Microsoft?',
        options: [
          'Yes, it is cryptographic sandboxing enforced by the Windows kernel.',
          'No, it is a configuration preference designed to prevent accidental execution, easily bypassed via flags such as `-ExecutionPolicy Bypass`.',
          'Yes, it blocks all unsigned .ps1 files from ever loading into memory.',
          'No, but it requires local administrator privileges to bypass.',
        ],
        correctIndex: 1,
        explanation: 'Microsoft explicitly documents PowerShell ExecutionPolicy as a safety net against accidental script invocation, not a security boundary. It can be bypassed in memory or via command line arguments (e.g. `powershell -ep bypass`).',
      },
      {
        prompt: 'What is the role of the Antimalware Scan Interface (AMSI) in modern Windows environments?',
        options: [
          'It replaces the Windows Defender service completely.',
          'It provides an open interface allowing applications (like PowerShell, wscript, and Office) to send de-obfuscated script buffers to installed antivirus engines before execution.',
          'It monitors hard drive SMART errors.',
          'It handles SSL/TLS certificate verification for PowerShell WebRequests.',
        ],
        correctIndex: 1,
        explanation: 'AMSI allows scripting engines to pass fully unpacked, de-obfuscated buffers in memory to whatever antimalware product is registered on the host just prior to evaluation.',
      },
      {
        prompt: 'How do memory-based AMSI bypasses commonly disable AMSI scanning within a current PowerShell process?',
        options: [
          'By stopping the amsi.sys driver using `net stop`',
          'By patching bytes in memory of `amsi.dll!AmsiScanBuffer` to return `E_INVALIDARG` or `AMSI_RESULT_CLEAN`',
          'By deleting amsi.dll from C:\\Windows\\System32',
          'By renaming the powershell.exe executable',
        ],
        correctIndex: 1,
        explanation: 'A classic AMSI bypass uses Win32 memory APIs (VirtualProtect) to overwrite the entry point of `AmsiScanBuffer` in `amsi.dll` with an assembly snippet (like `mov eax, 0x80070057; ret`) so it always signals an invalid parameter or clean result without scanning.',
      },
      {
        prompt: 'What command-line parameter allows executing a Base64-encoded Unicode PowerShell payload directly from the console or an exploit string?',
        options: [
          '-EncodedCommand (-e / -enc)',
          '-Base64String',
          '-PayloadString',
          '-UnicodeExec',
        ],
        correctIndex: 0,
        explanation: 'The `-EncodedCommand` (or `-enc`) parameter accepts a UTF-16LE Base64-encoded string, which avoids quote escaping issues and simplifies launching complex scripts.',
      },
      {
        prompt: 'What logging feature in PowerShell records complete script blocks when executed, regardless of obfuscation techniques?',
        options: [
          'PowerShell Transcription Logging only',
          'Script Block Logging (Event ID 4104)',
          'Module Logging (Event ID 4103) only',
          'Windows Defender Exploit Guard Event 1116',
        ],
        correctIndex: 1,
        explanation: 'Script Block Logging (Event ID 4104) captures the content of script blocks as they are executed by the PowerShell engine, capturing dynamically decoded or de-obfuscated code.',
      },
    ],
  },

  'AND-MOD-001': {
    title: 'Android Architecture & ART Internals Assessment',
    description: 'Assess your knowledge of Zygote, ART execution models, app sandboxing, DEX structures, and Linux security primitives in Android.',
    questions: [
      {
        prompt: 'What is the role of the Zygote daemon in the Android OS architecture?',
        options: [
          'It acts as the root CA store for APK signature verification.',
          'It is a master process with pre-warmed system libraries and classes that forks new processes for each Android application upon launch.',
          'It is a kernel module that enforces SELinux MAC policy on Binder IPC calls.',
          'It manages hardware device drivers for ARM64 chipsets.',
        ],
        correctIndex: 1,
        explanation: 'Zygote starts at boot, loads core Android framework classes and native libraries, and then listens on a socket to fork instances with copy-on-write memory for newly launched apps, minimizing startup latency.',
      },
      {
        prompt: 'How does Android enforce application isolation at the OS layer?',
        options: [
          'Every app runs in its own Docker container.',
          'Each installed application is assigned a distinct Linux User ID (UID) and runs in its own sandboxed process with POSIX permissions.',
          'All applications run under the same "android" user with chroot.',
          'Sandboxing is enforced exclusively by the Java runtime, not the Linux kernel.',
        ],
        correctIndex: 1,
        explanation: 'Android assigns each installed application a unique Linux UID (e.g. `u0_a123`). The Linux kernel enforces standard process and file access boundaries between apps based on these UIDs.',
      },
      {
        prompt: 'What is the difference between Dalvik and Android Runtime (ART)?',
        options: [
          'Dalvik was pure AOT compilation; ART is pure interpretation.',
          'Dalvik used JIT compilation at runtime; ART uses Ahead-Of-Time (AOT), JIT, and Profile-Guided Compilation into native ELF binaries (OAT).',
          'Dalvik only supported x86; ART only supports ARM64.',
          'ART replaces the Linux kernel with a microkernel.',
        ],
        correctIndex: 1,
        explanation: 'Dalvik executed DEX bytecode with JIT. ART compiles DEX bytecode into native code using AOT during installation/idle time combined with a runtime JIT compiler and profile-guided optimization.',
      },
      {
        prompt: 'What file format contains compiled bytecode for Android applications before it is packed into an APK?',
        options: [
          'DEX (Dalvik Executable)',
          'CLASS (Java Bytecode)',
          'SO (Shared Object)',
          'EXE (PE Format)',
        ],
        correctIndex: 0,
        explanation: 'Java/Kotlin source code is compiled into standard .class files, then translated by the D8/R8 toolchain into Dalvik Executable (.dex) format containing register-based bytecode.',
      },
      {
        prompt: 'What security model in modern Android controls kernel-level inter-process communication and restricts root processes from accessing arbitrary raw devices?',
        options: [
          'AppArmor',
          'Security-Enhanced Linux (SELinux) in Enforcing mode',
          'Windows Defender Device Guard',
          'POSIX DAC only',
        ],
        correctIndex: 1,
        explanation: 'Android uses SELinux Mandatory Access Control (MAC) in Enforcing mode to confine all processes, including those with UID 0 (root), preventing unauthorized device access or privilege expansion.',
      },
    ],
  },

  'AND-MOD-002': {
    title: 'APK Reverse Engineering & Smali Weaponization Assessment',
    description: 'Verify your proficiency in decompilation, Smali patching, APK manifest tampering, and signing integrity mechanics.',
    questions: [
      {
        prompt: 'What intermediate assembly-like language is generated when disassembling classes.dex with APKTool or Baksmali?',
        options: [
          'LLVM IR',
          'Smali',
          'ARM64 Assembly',
          'Bytecode ASM',
        ],
        correctIndex: 1,
        explanation: 'Baksmali/APKTool disassembles DEX bytecode into Smali, an assembly-like syntax that directly reflects register operations and Dalvik opcodes.',
      },
      {
        prompt: 'In Smali syntax, what opcode is typically modified to invert a conditional branch (e.g., bypassing a license or root check)?',
        options: [
          'Changing `if-eqz` to `if-nez` (or adding `goto`)',
          'Changing `nop` to `const/4`',
          'Changing `return-void` to `throw`',
          'Changing `invoke-virtual` to `monitor-enter`',
        ],
        correctIndex: 0,
        explanation: 'Conditional branches in Smali evaluate registers (such as `if-eqz v0, :cond_0`). Swapping `if-eqz` to `if-nez` or replacing it with an unconditional `goto` flips the logic of authentication and tamper checks.',
      },
      {
        prompt: 'Why must a modified APK be re-signed before it can be installed on an Android device?',
        options: [
          'Android requires all APKs to have a valid cryptographic signature before the Package Manager will install them.',
          'Android devices will fail to boot if an unsigned app is detected.',
          'Unsigned APKs are converted to read-only memory.',
          'The Google Play Store automatically decrypts unsigned files.',
        ],
        correctIndex: 0,
        explanation: 'Android Package Manager enforces that all installed applications are cryptographically signed. If the APK signature block is missing or invalid, installation fails with `INSTALL_PARSE_FAILED_NO_CERTIFICATES`.',
      },
      {
        prompt: 'What tool is standard for decompiling APKs directly into readable Java source code for static analysis?',
        options: [
          'JADX (jadx-gui)',
          'GDB',
          'Wireshark',
          'OllyDbg',
        ],
        correctIndex: 0,
        explanation: 'JADX is the industry-standard decompiler for transforming Android DEX bytecode into readable Java source code and inspecting resources and manifests.',
      },
      {
        prompt: 'Which AndroidManifest.xml attribute allows an application to accept cleartext HTTP traffic on Android 9 (API 28) and higher?',
        options: [
          'android:usesCleartextTraffic="true"',
          'android:allowBackup="true"',
          'android:debuggable="true"',
          'android:exported="true"',
        ],
        correctIndex: 0,
        explanation: 'Android 9+ blocks cleartext HTTP by default. Setting `android:usesCleartextTraffic="true"` or customizing network_security_config.xml permits unencrypted traffic.',
      },
    ],
  },

  'AND-MOD-003': {
    title: 'Dynamic Instrumentation with Frida & Xposed Assessment',
    description: 'Test your understanding of runtime method hooking, SSL pinning bypasses, native library interception, and Frida scripts.',
    questions: [
      {
        prompt: 'What underlying engine powers Frida’s script evaluation inside the target Android process?',
        options: [
          'Google V8 or QuickJS JavaScript engine injected into the target process',
          'Python 3 interpreter compiled statically',
          'Ruby runtime daemon',
          'WebAssembly sandbox running in the kernel',
        ],
        correctIndex: 0,
        explanation: 'Frida injects a dynamic library (frida-agent.so) containing the Google V8 (or QuickJS) JavaScript engine, enabling custom hooks written in JavaScript to execute in the target process address space.',
      },
      {
        prompt: 'In Frida for Android, which API hook is commonly used to intercept Java methods in runtime?',
        options: [
          'Java.perform(function() { var target = Java.use("com.example.Target"); target.method.implementation = function(...) {...}; });',
          'Process.hook("com.example.Target.method")',
          'Android.intercept("method")',
          'NativeFunction.attach("Java_com_example_Target_method")',
        ],
        correctIndex: 0,
        explanation: '`Java.perform()` attaches to the JVM, and `Java.use()` wraps the target Java class, allowing reassignment of `.implementation` to execute custom replacement logic and inspect arguments.',
      },
      {
        prompt: 'What is SSL Pinning in Android applications, and why is Frida commonly used against it?',
        options: [
          'SSL Pinning disables TLS encryption; Frida turns encryption back on.',
          'SSL Pinning hardcodes expected certificate or public key hashes in the app, preventing proxies (Burp Suite) from intercepting traffic; Frida hooks trust managers to always accept the proxy certificate.',
          'SSL Pinning prevents users from taking screenshots.',
          'SSL Pinning is a hardware encryption feature of Qualcomm processors.',
        ],
        correctIndex: 1,
        explanation: 'SSL Pinning validates the server certificate against a pinned hash. Frida dynamically hooks TrustManager, OkHttp CertificatePinner, or Conscrypt methods to bypass the validation checks.',
      },
      {
        prompt: 'How does Frida intercept native C/C++ functions exported by shared libraries (.so)?',
        options: [
          'Interceptor.attach(Module.findExportByName("libtarget.so", "functionName"), { onEnter: function(args) {...} })',
          'Java.use("libtarget.so").functionName.implementation',
          'NativeHook.invoke("libtarget.so")',
          'Frida cannot hook native functions, only Java.',
        ],
        correctIndex: 0,
        explanation: '`Interceptor.attach()` attaches to raw memory addresses or exported symbols found via `Module.findExportByName()`, providing `onEnter` and `onLeave` callback hooks.',
      },
      {
        prompt: 'What technique do anti-Frida protections commonly use to detect the presence of Frida on a device?',
        options: [
          'Scanning for open port 27042, checking /proc/net/tcp, and inspecting /proc/self/maps for "frida-agent.so"',
          'Reading the battery charge level',
          'Checking the device screen refresh rate',
          'Querying the GPS location',
        ],
        correctIndex: 0,
        explanation: 'Anti-Frida routines look for the default frida-server TCP port (27042), scan `/proc/self/maps` for loaded libraries matching "frida", inspect named pipes, and verify thread names (gmain/gdbus).',
      },
    ],
  },

  'AND-MOD-004': {
    title: 'Binder IPC & Broadcast Hijacking Assessment',
    description: 'Demonstrate your knowledge of Android Intent filters, exported component attack surfaces, PendingIntent leaks, and Binder transaction security.',
    questions: [
      {
        prompt: 'What is the security risk of having `android:exported="true"` on an Activity or Service without defining `android:permission`?',
        options: [
          'The component uses more memory.',
          'Any third-party application on the device can invoke that component, potentially accessing sensitive data or triggering privileged actions.',
          'The application cannot be uninstalled.',
          'Google Play will reject the app automatically in all circumstances.',
        ],
        correctIndex: 1,
        explanation: 'Exported components without permissions can be launched by any app on the device via implicit or explicit intents, enabling Intent Redirection and unauthorized execution.',
      },
      {
        prompt: 'What is a "PendingIntent Mutability" vulnerability (addressed in Android 12 via FLAG_IMMUTABLE)?',
        options: [
          'A PendingIntent cannot be executed if the app crashes.',
          'If a PendingIntent is mutable, a malicious recipient application can alter the underlying intent (filling in actions or URIs) before sending it with the original application’s privileges.',
          'It allows downloading arbitrary APKs over HTTP.',
          'It leaks the user screen resolution to the notification manager.',
        ],
        correctIndex: 1,
        explanation: 'A mutable PendingIntent allows a receiver to modify its target component, action, or extras. When the PendingIntent is sent, it executes with the permissions and identity of the issuing app.',
      },
      {
        prompt: 'Which inter-process communication (IPC) mechanism is the core kernel-backed communication channel in Android?',
        options: [
          'Binder IPC (via /dev/binder)',
          'System V Shared Memory',
          'Raw Unix Domain Sockets only',
          'Windows Named Pipes',
        ],
        correctIndex: 0,
        explanation: 'Binder is Android’s custom IPC mechanism implemented as a Linux kernel driver (`/dev/binder`), providing fast synchronous IPC, reference counting, and UID/PID credential passing.',
      },
      {
        prompt: 'How can an attacker hijack an implicit broadcast sent via `sendBroadcast(intent)` without a receiver permission?',
        options: [
          'By listening to WiFi traffic',
          'By registering a BroadcastReceiver with a high priority intent-filter for the action, intercepting the broadcast before or alongside legitimate receivers',
          'By disabling Bluetooth',
          'By flashing a custom recovery ROM',
        ],
        correctIndex: 1,
        explanation: 'Implicit broadcasts without destination permissions can be intercepted by any registered BroadcastReceiver on the device that matches the intent filter, leaking sensitive broadcast extras.',
      },
      {
        prompt: 'In Android Binder services, how does a service implementation verify the identity of the calling application?',
        options: [
          'By calling `Binder.getCallingUid()` and `Binder.getCallingPid()`',
          'By inspecting HTTP cookies in the request',
          'By parsing the user agent string',
          'By checking the current battery temperature',
        ],
        correctIndex: 0,
        explanation: 'The Binder kernel driver securely attaches the caller’s Linux UID and PID to every transaction. Services query `Binder.getCallingUid()` to enforce permission checks.',
      },
    ],
  },

  'AND-MOD-005': {
    title: 'ARM64 Native Shellcode & JNI Exploitation Assessment',
    description: 'Verify your understanding of Android NDK, ARM64 register architecture, JNI boundary vulnerabilities, and native memory exploitation.',
    questions: [
      {
        prompt: 'In 64-bit ARM architecture (AArch64), which register holds the Return Address during function calls?',
        options: [
          'X30 (Link Register / LR)',
          'X0 (First Parameter)',
          'X31 (Zero Register)',
          'SP (Stack Pointer)',
        ],
        correctIndex: 0,
        explanation: 'In ARM64, the link register X30 holds the return address when calling a subroutine via `BL` or `BLR`. Returning to the caller executes `RET`, which jumps to the address in X30.',
      },
      {
        prompt: 'What instruction in ARM64 triggers a Linux system call (syscall)?',
        options: [
          'SVC #0',
          'INT 0x80',
          'SYSCALL',
          'TRAP',
        ],
        correctIndex: 0,
        explanation: 'ARM64 triggers user-to-kernel supervisor calls using `SVC #0` (Supervisor Call), passing the syscall number in register X8 and arguments in X0–X5.',
      },
      {
        prompt: 'What is the function of the Java Native Interface (JNI) in Android apps?',
        options: [
          'It provides an interface allowing Java/Kotlin code running in ART to call and be called by native applications and libraries written in C/C++.',
          'It compiles Java source files into APK archives.',
          'It manages push notifications from Firebase Cloud Messaging.',
          'It replaces SQLite with a key-value store.',
        ],
        correctIndex: 0,
        explanation: 'JNI enables interoperability between managed Java/Kotlin code on ART and unmanaged native shared libraries (.so) compiled using the Android NDK.',
      },
      {
        prompt: 'Why are memory corruption vulnerabilities in native Android libraries (.so) often more dangerous than vulnerabilities in Java/Kotlin code?',
        options: [
          'They bypass memory safety protections of managed runtimes, potentially enabling arbitrary code execution, ROP chains, and shellcode execution.',
          'They automatically grant root UID 0 without kernel exploits.',
          'They disable the device screen.',
          'They cannot be analyzed with reverse engineering tools.',
        ],
        correctIndex: 0,
        explanation: 'Native C/C++ code compiled with the NDK lacks managed bounds-checking and garbage collection, opening doors to buffer overflows, use-after-free, and type confusions.',
      },
      {
        prompt: 'What exploit mitigation in modern Android randomizes the memory locations of program headers, libraries, stack, and heap?',
        options: [
          'Address Space Layout Randomization (ASLR)',
          'Data Execution Prevention (DEP/NX) only',
          'Control Flow Integrity (CFI) only',
          'Stack Canaries only',
        ],
        correctIndex: 0,
        explanation: 'ASLR randomizes the base memory addresses of the executable, shared libraries, heap, and stack, preventing hardcoded shellcode pointers and requiring info leaks for ROP.',
      },
    ],
  },

  'AND-MOD-006': {
    title: 'Android Rooting & Kernel Vulnerabilities Assessment',
    description: 'Assess your knowledge of Linux kernel exploits on Android, SELinux policy transitions, Magisk systemless rooting, and init processes.',
    questions: [
      {
        prompt: 'What is "Systemless Root" (as popularized by Magisk), and why is it superior to legacy root methods?',
        options: [
          'It modifies /system partition directly on disk.',
          'It mounts a tmpfs overlay over system files in RAM and patches the boot image without modifying the read-only /system partition, keeping dm-verity and OTA updates intact.',
          'It deletes the bootloader completely.',
          'It removes SELinux from the kernel source.',
        ],
        correctIndex: 1,
        explanation: 'Systemless root modifies the boot image (ramdisk) rather than the physical /system partition, overlaying necessary binaries (su) in memory while passing dm-verity integrity checks.',
      },
      {
        prompt: 'What is dm-verity (Device Mapper Verity) in the Android boot chain?',
        options: [
          'A cryptographic hash tree verification mechanism in the Linux kernel that ensures block devices (like /system) have not been modified or corrupted.',
          'An app that scans for malware on the SD card.',
          'A Bluetooth device pairing protocol.',
          'A hardware SIM card lock feature.',
        ],
        correctIndex: 0,
        explanation: 'dm-verity uses a kernel driver to check every block read from disk against a signed SHA-256 hash tree. If a block is altered, the device fails integrity and reboots or blocks execution.',
      },
      {
        prompt: 'When an attacker gains arbitrary kernel read/write via a kernel vulnerability (e.g. Dirty COW or use-after-free), what credential structure is typically overwritten to achieve root?',
        options: [
          'The `struct cred` of the current process, setting uid, gid, suid, and euid to 0',
          'The /etc/passwd file in RAM',
          'The display driver framebuffer',
          'The AndroidManifest.xml in storage',
        ],
        correctIndex: 0,
        explanation: 'In the Linux kernel, process credentials reside in `struct cred`. Setting the UID, GID, EUID, and capabilities to 0 grants full root privileges in the kernel context.',
      },
      {
        prompt: 'What is the purpose of the Android Verified Boot (AVB) chain of trust from ROM to Userland?',
        options: [
          'Ensuring each stage of the boot sequence (BootROM -> Bootloader -> Kernel/DTB -> System) cryptographically validates the signature of the next stage before executing it.',
          'Verifying that the battery is genuine.',
          'Encrypting user contacts in the cloud.',
          'Checking that cellular towers are authorized.',
        ],
        correctIndex: 0,
        explanation: 'Verified Boot establishes an unbroken chain of trust starting from hardware-fused root of trust (BootROM), ensuring only authenticated code runs from bootloader through kernel.',
      },
      {
        prompt: 'How does Magisk Hide / Shamiko conceal root status from applications using Google Play Integrity API or SafetyNet?',
        options: [
          'By unmounting root paths and Magisk sockets from the target app’s mount namespace and hooking libc calls that inspect root binaries',
          'By turning off the device internet connection',
          'By spoofing GPS coordinates',
          'By deleting the Google Play Services app',
        ],
        correctIndex: 0,
        explanation: 'Root hiders manipulate the mount namespace of the inspected application so `/system/bin/su`, Magisk modules, and prop indicators are invisible inside that app sandbox.',
      },
    ],
  },
};

/**
 * Fallback generator for newly created or custom module cards.
 * Generates an offensive security quiz tailored to the card's metadata.
 */
function generateFallbackQuiz(card) {
  const isAndroid = (card.courseId || '').toLowerCase() === 'android';
  const prefix = isAndroid ? 'Android' : 'Windows';

  return {
    title: `${card.title} — Module Knowledge Assessment`,
    description: `Demonstrate your technical understanding of ${card.title} (${card.serialNumber}). A passing score of 70% is required to mark this module as completed.`,
    questions: [
      {
        prompt: `In the context of ${card.title}, what is the primary security objective or vulnerability mechanism explored?`,
        options: [
          `Understanding the underlying system architecture, attack surfaces, and threat models associated with ${card.title}.`,
          'Disabling all network interfaces permanently to prevent forensic capture.',
          'Using default credentials across legacy protocols without encryption.',
          'Bypassing physical hardware tamper switches on the device.',
        ],
        correctIndex: 0,
        explanation: `The core objective of ${card.title} focuses on analyzing system-level behaviors, exploitation primitives, and defensive mechanisms.`,
      },
      {
        prompt: `Which defensive logging, auditing, or runtime detection mechanism is most relevant when analyzing ${card.title}?`,
        options: [
          isAndroid
            ? 'Monitoring logcat buffers, SELinux audit denials, and runtime instrumentation hooks.'
            : 'Auditing Event Viewer telemetry, Sysmon event IDs, and process execution telemetry.',
          'Disabling security telemetry entirely in production environments.',
          'Ignoring memory execution flags and focusing solely on disk storage.',
          'Using unencrypted cleartext logging across local storage.',
        ],
        correctIndex: 0,
        explanation: `Comprehensive detection requires correlating runtime telemetry (${isAndroid ? 'SELinux, logcat, and ART hooks' : 'Sysmon, Event Log, and ETW'}) to identify anomalous activity.`,
      },
      {
        prompt: `What privilege level or boundary is typically targeted or audited during the execution of ${card.title}?`,
        options: [
          isAndroid
            ? 'Transitioning across application sandbox boundaries or elevating from unprivileged UID to system/root.'
            : 'Elevating privileges from medium integrity user context to SYSTEM, or bypassing UAC and AppLocker.',
          'Restricting access exclusively to guest accounts with no shell access.',
          'Running strictly within ephemeral read-only test environments.',
          'Restricting file execution to signed Microsoft Office templates.',
        ],
        correctIndex: 0,
        explanation: `Exploitation and defense workflows evaluate security boundaries (${isAndroid ? 'UID sandboxing and SELinux domains' : 'Integrity levels, UAC, and token privileges'}).`,
      },
      {
        prompt: `How should an engineer or red teamer safely test techniques related to ${card.title}?`,
        options: [
          'Within an isolated, dedicated research laboratory with proper instrumentation and authorization.',
          'Directly on production customer environments without notification.',
          'By executing untrusted payloads on personal unencrypted laptops.',
          'By disabling all audit logging on public network gateways.',
        ],
        correctIndex: 0,
        explanation: 'Offensive security research must always be conducted within isolated test harnesses and virtualized lab environments.',
      },
      {
        prompt: `What is the minimum passing score required on this assessment to mark "${card.title}" as completed?`,
        options: [
          '70% minimum score (3.5 out of 5 questions or higher)',
          '50% minimum score',
          '100% perfect score only',
          'Zero questions required',
        ],
        correctIndex: 0,
        explanation: 'Platform standards mandate achieving a minimum threshold of 70% to prove competency and unlock module completion.',
      },
    ],
  };
}

/**
 * Ensures a quiz exists for a given Card document.
 * If none exists, creates one and saves to MongoDB.
 */
async function ensureModuleQuiz(card) {
  if (!card || card.section !== 'modules') return null;

  // Check if quiz already exists
  const existing = await Quiz.findOne({ card: card._id });
  if (existing) return existing;

  const template = MODULE_QUIZ_TEMPLATES[card.serialNumber] || generateFallbackQuiz(card);

  const questions = template.questions.map((q) => {
    const options = q.options.map((text) => ({
      _id: new mongoose.Types.ObjectId(),
      text,
    }));

    const correctOptionId = options[q.correctIndex]._id;

    return {
      _id: new mongoose.Types.ObjectId(),
      prompt: q.prompt,
      options,
      correctOptionId,
      explanation: q.explanation || '',
      points: 1,
    };
  });

  const quiz = await Quiz.create({
    card: card._id,
    courseId: (card.courseId || 'windows').toLowerCase(),
    title: template.title,
    description: template.description || '',
    passingScore: 70,
    maxAttempts: null, // Unlimited retries
    timeLimitMinutes: null,
    questions,
    isActive: true,
  });

  logger.info({ quizId: quiz._id, cardId: card._id, serialNumber: card.serialNumber }, '[QUIZ_PROVISIONER] Provisioned module quiz');
  return quiz;
}

/**
 * Iterates through all module cards in the database and ensures every module has a quiz.
 * Idempotent, safe to run on startup or during seed.
 */
async function ensureAllModuleQuizzes() {
  const moduleCards = await Card.find({ section: 'modules' });
  let createdCount = 0;

  for (const card of moduleCards) {
    const existing = await Quiz.findOne({ card: card._id });
    if (!existing) {
      await ensureModuleQuiz(card);
      createdCount++;
    }
  }

  if (createdCount > 0) {
    logger.info({ createdCount }, `[QUIZ_PROVISIONER] Automatically provisioned ${createdCount} module quizzes`);
  }

  return { totalModules: moduleCards.length, newlyCreated: createdCount };
}

module.exports = {
  MODULE_QUIZ_TEMPLATES,
  ensureModuleQuiz,
  ensureAllModuleQuizzes,
};
