
import api from '@/lib/api';

export interface CourseFilters {
  q?:         string;
  subject?:   string;
  mode?:      string;
  location?:  string;
  minRating?: number;
  maxFee?:    number;
  sortBy?:    string;
  page?:      number;
  limit?:     number;
}

// GET /api/courses — used by search page
export const searchCourses = async (filters: CourseFilters) => {
  // Remove undefined values so they don't get sent as empty params
  const params = Object.fromEntries(
    Object.entries(filters).filter(([_, v]) => v !== undefined && v !== '' && v !== 0)
  );
  const { data } = await api.get('/courses', { params });
  return data; // { courses, total, totalPages, currentPage }
};

// GET /api/courses/:id — used by class detail page
export const getCourseById = async (id: number | string) => {
  const { data } = await api.get(`/courses/${id}`);
  return data;
};

export interface Review {
  id: number;
  comment: string;
  createdAt: string;
  student?: { id?: number | string; name: string };
  student_id?: number | string; // fallback shape in case author id is flat, not nested
}

// GET /api/courses/:id/reviews — used by reviews tab
export const getCourseReviews = async (id: number | string): Promise<Review[]> => {
  const { data } = await api.get(`/courses/${id}/reviews`);
  return data;
};

// POST /api/courses/:id/reviews — submit a review
export const submitReview = async (id: number | string, rating: number, comment: string): Promise<Review> => {
  const { data } = await api.post(`/courses/${id}/reviews`, { rating, comment });
  return data;
};

// POST /api/courses — create a course
export const createClass = async (data: any) => {
  const response = await api.post('/courses', data);
  return response.data;
};

// PUT /api/courses/:id — update a course
export const updateClass = async (id: number | string, data: any) => {
  // The `api` instance defaults Content-Type to application/json for every
  // request; axios then JSON-stringifies FormData bodies (used here whenever
  // the edit form attaches a new banner) instead of sending multipart, so
  // multer's req.file on the backend ends up undefined and the uploaded
  // banner is silently dropped. Clearing the header for FormData payloads
  // lets axios/the browser set the correct multipart/form-data boundary
  // instead; plain (non-FormData) payloads still get JSON-encoded normally.
  const isFormData = typeof FormData !== 'undefined' && data instanceof FormData;
  const response = await api.put(`/courses/${id}`, data, isFormData ? { headers: { 'Content-Type': null } } : undefined);
  return response.data;
};

// DELETE /api/courses/:id — delete a course
export const deleteClass = async (id: number | string) => {
  const response = await api.delete(`/courses/${id}`);
  return response.data;
};

export interface CourseFinancials {
  fee?: number;
  daysPerMonth?: number;
  monthlySpend?: number;
}

// PATCH /api/courses/:id/financials — used by the Revenue Analytics page to
// let a tutor set fee / days-per-month / monthly spend for one class without
// touching (or requiring) any of the other course fields.
export const updateCourseFinancials = async (id: number | string, data: CourseFinancials) => {
  const response = await api.patch(`/courses/${id}/financials`, data);
  return response.data;
};

// GET /api/courses/stats — platform statistics for landing page hero
export const getPlatformStats = async () => {
  const { data } = await api.get('/courses/stats');
  return data; // { activeTutors, studentsEnrolled, subjectsAvailable }
};

export const classService = {
  searchCourses,
  getCourseById,
  getCourseReviews,
  submitReview,
  getPlatformStats,
  createClass,
  updateClass,
  updateCourseFinancials,
  deleteClass,
};

export default classService;