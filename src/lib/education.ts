export type EducationCategory = 'Engineering' | 'Diploma' | 'Nursing' | 'Agriculture';

export interface CourseConfig {
  id: EducationCategory;
  label: string;
  durationYears: number;
  hasDepartments: boolean;
  departments: string[];
  years: string[];
}

export const EDUCATION_CATEGORIES: Record<EducationCategory, CourseConfig> = {
  Engineering: {
    id: 'Engineering',
    label: 'Engineering',
    durationYears: 4,
    hasDepartments: true,
    departments: ['CSE', 'AI & DS', 'Electrical', 'Mechanical', 'Civil'],
    years: ['First Year', 'Second Year', 'Third Year', 'Fourth Year'],
  },
  Diploma: {
    id: 'Diploma',
    label: 'Diploma',
    durationYears: 3,
    hasDepartments: true,
    departments: ['CSE', 'Electrical', 'AI & ML', 'Civil', 'Agriculture'],
    years: ['First Year', 'Second Year', 'Third Year'],
  },
  Nursing: {
    id: 'Nursing',
    label: 'Nursing',
    durationYears: 4,
    hasDepartments: false,
    departments: ['Nursing'],
    years: ['First Year', 'Second Year', 'Third Year', 'Fourth Year'],
  },
  Agriculture: {
    id: 'Agriculture',
    label: 'Agriculture',
    durationYears: 4,
    hasDepartments: false,
    departments: ['Agriculture'],
    years: ['First Year', 'Second Year', 'Third Year', 'Fourth Year'],
  },
};

export const EDUCATION_CATEGORY_LIST: CourseConfig[] = [
  EDUCATION_CATEGORIES.Engineering,
  EDUCATION_CATEGORIES.Diploma,
  EDUCATION_CATEGORIES.Nursing,
  EDUCATION_CATEGORIES.Agriculture,
];

export const ALL_DEPARTMENTS: string[] = Array.from(
  new Set(EDUCATION_CATEGORY_LIST.flatMap((c) => c.departments)),
);

export const ALL_ACADEMIC_YEARS: string[] = [
  'First Year',
  'Second Year',
  'Third Year',
  'Fourth Year',
];

export function isEducationCategory(value: unknown): value is EducationCategory {
  return (
    value === 'Engineering' ||
    value === 'Diploma' ||
    value === 'Nursing' ||
    value === 'Agriculture'
  );
}

export function getCourseConfig(category: EducationCategory): CourseConfig {
  return EDUCATION_CATEGORIES[category];
}

export interface EducationValidationResult {
  valid: boolean;
  error?: string;
  educationCategory?: EducationCategory;
  courseDurationYears?: number;
  department?: string;
  yearOfStudy?: string;
}

export function validateStudentEducation(
  categoryInput: unknown,
  departmentInput: unknown,
  yearInput: unknown,
): EducationValidationResult {
  const categoryRaw = typeof categoryInput === 'string' ? categoryInput.trim() : '';
  if (!isEducationCategory(categoryRaw)) {
    return {
      valid: false,
      error: 'Please select a valid Education Category: Engineering, Diploma, Nursing, or Agriculture.',
    };
  }

  const config = EDUCATION_CATEGORIES[categoryRaw];
  const yearRaw = typeof yearInput === 'string' ? yearInput.trim() : '';
  if (!config.years.includes(yearRaw)) {
    return {
      valid: false,
      error: `Invalid academic year "${yearRaw || 'blank'}" for ${config.label} (${config.durationYears} Years). Allowed values: ${config.years.join(', ')}.`,
    };
  }

  const deptRaw = typeof departmentInput === 'string' ? departmentInput.trim() : '';
  if (!config.departments.includes(deptRaw)) {
    return {
      valid: false,
      error: `Invalid department "${deptRaw || 'blank'}" for ${config.label}. Allowed values: ${config.departments.join(', ')}.`,
    };
  }

  return {
    valid: true,
    educationCategory: config.id,
    courseDurationYears: config.durationYears,
    department: deptRaw,
    yearOfStudy: yearRaw,
  };
}
