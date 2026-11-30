export type CategoryKey =
  | 'Academic'
  | 'Examination'
  | 'Admission'
  | 'Administrative'
  | 'Attendance'
  | 'Placement';

export interface CollegeCategory {
  id: string;
  key: CategoryKey;
  title: string;
  description: string;
  bgColor: string;
  subtopics: string[];
  sampleQuestions: string[];
}

export interface CollegeFaq {
  id: string;
  category: CategoryKey;
  question: string;
  answer: string;
  sourceTitle: string;
  isPublished: boolean;
}

export interface CollegeNotice {
  id: string;
  title: string;
  category: CategoryKey;
  noticeType: 'Notice' | 'Exam Circular' | 'Academic Calendar' | 'Syllabus' | 'Department Info';
  body: string;
  effectiveDate?: string;
  sourceRef: string;
  isPublished: boolean;
}

export interface KnowledgeDoc {
  id: string;
  title: string;
  category: CategoryKey;
  docType: string;
  fileName: string;
  fileSize: number;
  summary: string;
  chunkCount: number;
  isPublished: boolean;
}

export interface KnowledgeChunk {
  id: string;
  docId: string;
  docTitle: string;
  category: CategoryKey;
  chunkIndex: number;
  content: string;
  isPublished: boolean;
}

export type ChatMode = 'auto' | 'normal' | 'exam';

export type SearchSourceMode = 'auto' | 'college' | 'web' | 'ai';

export type SourceStrategy = 'ai' | 'college' | 'web' | 'combined';

export interface WebSourceCitation {
  title: string;
  siteName: string;
  domain: string;
  url?: string;
  publishedDate?: string;
  sourceType: 'college' | 'web' | 'ai';
}

export function sanitizeExternalUrl(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function serializeSourceCitation(cite: WebSourceCitation): string {
  if (cite.sourceType === 'college' && !cite.url) {
    return cite.title;
  }
  const compact = {
    t: cite.title.slice(0, 120),
    s: cite.siteName.slice(0, 60),
    d: cite.domain.slice(0, 80),
    u: sanitizeExternalUrl(cite.url)?.slice(0, 360),
    dt: cite.publishedDate?.slice(0, 40),
    tp: cite.sourceType,
  };
  return `WEB::${JSON.stringify(compact)}`;
}

export function parseSourceCitation(raw: string): WebSourceCitation {
  if (raw.startsWith('WEB::')) {
    try {
      const data = JSON.parse(raw.slice(5)) as {
        t?: string;
        s?: string;
        d?: string;
        u?: string;
        dt?: string;
        tp?: string;
      };
      return {
        title: String(data.t || 'Web Reference'),
        siteName: String(data.s || data.d || 'Web'),
        domain: String(data.d || ''),
        url: sanitizeExternalUrl(data.u),
        publishedDate: data.dt ? String(data.dt) : undefined,
        sourceType:
          data.tp === 'college' ? 'college' : data.tp === 'ai' ? 'ai' : 'web',
      };
    } catch {
      // Fallback to plain title below
    }
  }
  return {
    title: raw,
    siteName: 'College Knowledge Base',
    domain: 'college-kb',
    sourceType: 'college',
  };
}

export type MarksFormat =
  | 'Auto'
  | 'Quick Answer'
  | '2 Marks'
  | '5 Marks'
  | '10 Marks'
  | '15 Marks'
  | 'Detailed Notes';

export interface AcademicContext {
  course: string;
  semester: string;
  subject: string;
  unit: string;
}

export const COURSE_OPTIONS = [
  'All Courses',
  'MCA',
  'BCA',
  'B.Tech / B.E. (CS/IT)',
  'B.Sc (CS/IT)',
  'M.Sc (CS)',
  'MBA',
] as const;

export const SEMESTER_OPTIONS = [
  'All Semesters',
  'Semester 1',
  'Semester 2',
  'Semester 3',
  'Semester 4',
  'Semester 5',
  'Semester 6',
  'Semester 7',
  'Semester 8',
] as const;

export const ACADEMIC_SUBJECTS = [
  'General Academic',
  'Web Technology',
  'PHP',
  'JavaScript',
  'HTML and CSS',
  'AngularJS',
  'ASP.NET',
  'Database Management Systems',
  'Artificial Intelligence',
  'Data Science',
  'Python',
  'Java',
  'Software Engineering',
  'Computer Networks',
  'Operating Systems',
  'Data Structures & Algorithms',
] as const;

export const UNIT_OPTIONS = [
  'All Units',
  'Unit 1',
  'Unit 2',
  'Unit 3',
  'Unit 4',
  'Unit 5',
  'Unit 6',
] as const;

export const MARKS_FORMAT_OPTIONS: MarksFormat[] = [
  'Auto',
  'Quick Answer',
  '2 Marks',
  '5 Marks',
  '10 Marks',
  '15 Marks',
  'Detailed Notes',
];

export const EXAM_SAMPLE_PROMPTS = [
  'Define PHP and explain its key features. (5 Marks)',
  'Differentiate between HTML and XML with examples.',
  'Explain MVC architecture with a diagram. (10 Marks)',
  'What are the advantages and disadvantages of AngularJS?',
  'Write a short note on HTTP cookies and sessions.',
  'Explain the working of ASP.NET request lifecycle.',
];

export const CHAT_STARTER_PROMPTS = [
  'When are End-Semester Exams scheduled and how do I download my hall ticket?',
  'Explain MVC architecture with a diagram. (10 Marks)',
  'Define PHP and explain its key features. (5 Marks)',
  'What is the procedure for a Bonafide Certificate and placement eligibility?',
];

export const COLLEGE_CATEGORIES: CollegeCategory[] = [
  {
    id: 'cat_academic',
    key: 'Academic',
    title: 'Academic Assistance',
    description: 'Subjects, syllabus, study materials, assignments & practicals.',
    bgColor: '#E5E1A7',
    subtopics: ['Subject Queries', 'Syllabus Info', 'Study Materials', 'Assignments', 'Practical Exams'],
    sampleQuestions: [
      'What is the syllabus structure and credit pattern for Semester 5 Computer Engineering?',
      'How are internal assignments and practical laboratory marks evaluated?',
      'Where can I access department study materials and lab manuals?',
    ],
  },
  {
    id: 'cat_examination',
    key: 'Examination',
    title: 'Examination Assistance',
    description: 'Timetable, hall tickets, exam rules, results & ATKT info.',
    bgColor: '#FDE473',
    subtopics: ['Exam Timetable', 'Hall Tickets', 'Exam Rules', 'Results & Revaluation', 'Internal & External'],
    sampleQuestions: [
      'When are End-Semester Theory Examinations scheduled and how do I download my hall ticket?',
      'What are the passing criteria for internal and external examinations?',
      'What documents are allowed inside the examination hall?',
    ],
  },
  {
    id: 'cat_admission',
    key: 'Admission',
    title: 'Admission Assistance',
    description: 'Procedures, eligibility, documents, fees & course details.',
    bgColor: '#BCE47B',
    subtopics: ['Admission Steps', 'Eligibility Criteria', 'Required Documents', 'Fee Structure', 'Course Intake'],
    sampleQuestions: [
      'What documents are required for First Year / Direct Second Year college admission?',
      'What is the annual tuition fee structure and installment schedule?',
      'What are the eligibility criteria for undergraduate engineering admissions?',
    ],
  },
  {
    id: 'cat_administrative',
    key: 'Administrative',
    title: 'Administrative Assistance',
    description: 'Bonafide, leaving certificate, ID card, scholarships & office.',
    bgColor: '#F8B952',
    subtopics: ['Bonafide Certificate', 'Leaving Certificate', 'Student ID Card', 'Scholarships', 'Office Timings'],
    sampleQuestions: [
      'How do I apply for a Bonafide Certificate and how many days does it take?',
      'What are the college administrative office timings and scholarship desk procedures?',
      'How do I request a duplicate Student ID card or Leaving Certificate?',
    ],
  },
  {
    id: 'cat_attendance',
    key: 'Attendance',
    title: 'Attendance Assistance',
    description: 'Minimum attendance rules, calculation & shortage policies.',
    bgColor: '#F2CCA8',
    subtopics: ['Minimum Requirement', 'Attendance Formula', 'Medical Condonation', 'Detention Policy'],
    sampleQuestions: [
      'What is the minimum attendance percentage required to appear for semester exams?',
      'How is overall attendance calculated across lectures and practical labs?',
      'What is the medical leave condonation policy for attendance shortage?',
    ],
  },
  {
    id: 'cat_placement',
    key: 'Placement',
    title: 'Placement Assistance',
    description: 'Internships, placement process, eligibility & career guidance.',
    bgColor: '#E5E0A8',
    subtopics: ['Internship Policy', 'Placement Drives', 'Eligibility Rules', 'Career Guidance'],
    sampleQuestions: [
      'What is the CGPA and active backlog eligibility criteria for campus placements?',
      'Are summer internships mandatory in Third Year, and how are credits awarded?',
      'How can students register with the Training & Placement (T&P) Cell?',
    ],
  },
];

export const INITIAL_VERIFIED_FAQS: Omit<CollegeFaq, 'id'>[] = [
  {
    category: 'Administrative',
    question: 'How do I apply for a Bonafide Certificate?',
    answer:
      'Submit the Bonafide Application Form at Student Counter No. 2 in the Administrative Block between 10:00 AM and 1:30 PM (Mon–Fri) along with a copy of your valid Student ID Card and latest fee receipt. Bonafide certificates are issued within 2 working days.',
    sourceTitle: 'Student Handbook — Administrative Procedures (Sec 4.1)',
    isPublished: true,
  },
  {
    category: 'Attendance',
    question: 'What is the minimum attendance requirement to appear for semester examinations?',
    answer:
      'Students must maintain a minimum of 75% attendance separately in theory lectures and practical/tutorial sessions as per University & College Academic Regulations. Up to 10% medical condonation (down to 65%) may be granted by the Principal only with verified medical certificates submitted within 7 days of recovery.',
    sourceTitle: 'Academic Regulations Ordinance — Attendance Policy (Rule 3.2)',
    isPublished: true,
  },
  {
    category: 'Examination',
    question: 'How do students obtain their Examination Hall Ticket?',
    answer:
      'Hall tickets are released on the Student Portal 7 days prior to the commencement of End-Semester Theory Examinations after clearance of examination fees, library dues, and minimum 75% attendance verification. Printed hall tickets must be stamped by the Examination Cell.',
    sourceTitle: 'Examination Cell Circular — Hall Ticket Issuance',
    isPublished: true,
  },
  {
    category: 'Examination',
    question: 'What are the passing marks for internal and external examinations?',
    answer:
      'Students must secure at least 40% marks separately in Internal Continuous Assessment (ICA / Mid-Sem) and End-Semester External Theory Examinations, as well as 40% aggregate in practical/oral heads.',
    sourceTitle: 'Examination Ordinance — Grading & Passing Standards',
    isPublished: true,
  },
  {
    category: 'Admission',
    question: 'What documents are required during college admission?',
    answer:
      'Original and two self-attested copies of: 10th & 12th Marksheets, Entrance Exam Scorecard (CET/JEE), College Allotment Letter, Transfer/Leaving Certificate, Migration Certificate (if applicable), Caste/Income/Domicile Certificate (for scholarship/reserved categories), Aadhaar Card, and 4 passport-size photographs.',
    sourceTitle: 'Admission Cell Prospectus 2026–27 (Checklist)',
    isPublished: true,
  },
  {
    category: 'Placement',
    question: 'What are the eligibility criteria for campus placement drives?',
    answer:
      'Final-year students registered with the Training & Placement (T&P) Cell must have a minimum CGPA of 6.5 (or company-specific threshold), no pending disciplinary records, and must follow the One-Student-One-Dream-Offer policy.',
    sourceTitle: 'Training & Placement Policy Manual (2026)',
    isPublished: true,
  },
  {
    category: 'Academic',
    question: 'How are practical exams and term-work submissions graded?',
    answer:
      'Term work (25 marks) is evaluated continuously through weekly lab journal completion, attendance, and mini-projects. External practical/oral examinations (25–50 marks) are conducted jointly by internal and external examiners as per the university practical schedule.',
    sourceTitle: 'Academic Syllabus & Practical Evaluation Guidelines',
    isPublished: true,
  },
];

export const INITIAL_VERIFIED_NOTICES: Omit<CollegeNotice, 'id'>[] = [
  {
    title: 'End-Semester Theory & Practical Examination Timetable (Winter Session)',
    category: 'Examination',
    noticeType: 'Exam Circular',
    body: 'Practical & Oral Examinations will be conducted from November 18 to November 28. End-Semester Theory Examinations commence from December 4 at 10:30 AM. Students must carry their stamped Hall Ticket and College ID Card; programmable calculators and smartwatches are strictly prohibited.',
    effectiveDate: '2026-11-18',
    sourceRef: 'Notice #EXAM/2026/114',
    isPublished: true,
  },
  {
    title: 'Academic Calendar & Odd Semester Schedule',
    category: 'Academic',
    noticeType: 'Academic Calendar',
    body: 'Classes commence July 15. Mid-Semester Assessment (MSA-I) is scheduled for September 8–12. Final Term-Work & Lab Journal certification deadline is November 12. Winter vacation runs December 24 to January 4.',
    effectiveDate: '2026-07-15',
    sourceRef: 'Academic Calendar 2026–27',
    isPublished: true,
  },
  {
    title: 'Government Scholarship & Freeship Renewal Notice',
    category: 'Administrative',
    noticeType: 'Notice',
    body: 'All EBC, OBC, SC, ST, and Minority scholarship applicants must submit their online portal acknowledgment along with Income Certificate and Aadhaar-seeded bank passbook copy to Administrative Counter No. 4 before October 30. Office hours: Monday–Friday 10:00 AM to 4:30 PM (Lunch 1:30–2:15 PM).',
    effectiveDate: '2026-10-30',
    sourceRef: 'Admin Circular #SCH/2026/42',
    isPublished: true,
  },
  {
    title: 'Summer Internship Credit & T&P Registration Guidelines',
    category: 'Placement',
    noticeType: 'Department Info',
    body: 'Third-year students must complete a minimum 4-to-6 week industry internship during the summer break to earn 2 audit/credit points in Semester 7. Submit offer letters and completion certificates to the Department T&P Coordinator.',
    effectiveDate: '2026-08-10',
    sourceRef: 'T&P Cell Directive #TP/2026/09',
    isPublished: true,
  },
  {
    title: 'Annual Fee Schedule & Installment Policy 2026–27',
    category: 'Admission',
    noticeType: 'Notice',
    body: 'Annual Tuition & Development Fee for Undergraduate Engineering is INR 1,18,000 per academic year (Open category). Students opting for 2-installment payment must clear 60% at admission and 40% before Semester 2 registration via the ERP Fee Portal.',
    effectiveDate: '2026-07-01',
    sourceRef: 'Accounts & Admission Fee Circular #FEE/2026/01',
    isPublished: true,
  },
];
