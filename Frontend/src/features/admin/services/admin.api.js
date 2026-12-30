import { api } from "../../../services/apiClient";

export async function getAdminOverview() {
  const response = await api.get("/api/admin/overview");
  return response.data;
}

export async function getAdminUsers({ page = 1, limit = 15, q = "", status = "all" } = {}) {
  const params = { page, limit, status };
  if (q && q.trim()) params.q = q.trim();
  const response = await api.get("/api/admin/users", { params });
  return response.data;
}

export async function toggleAdminUserBlock(userId, { isBlocked, reason = "" }) {
  const response = await api.patch(`/api/admin/users/${userId}/block`, { isBlocked, reason });
  return response.data;
}

export async function resetAdminUserQuota(userId) {
  const response = await api.post(`/api/admin/users/${userId}/reset-quota`);
  return response.data;
}

export async function deleteAdminUser(userId) {
  const response = await api.delete(`/api/admin/users/${userId}`);
  return response.data;
}

export async function getAdminSystemUsage() {
  const response = await api.get("/api/admin/usage");
  return response.data;
}

export async function purgeAdminStaleCache() {
  const response = await api.post("/api/admin/usage/purge-cache");
  return response.data;
}

export async function getAdminFeedbackModeration() {
  const response = await api.get("/api/admin/feedback");
  return response.data;
}

export async function updateAdminBugStatus(bugId, status) {
  const response = await api.patch(`/api/admin/bugs/${bugId}/status`, { status });
  return response.data;
}

export async function deleteAdminBug(bugId) {
  const response = await api.delete(`/api/admin/bugs/${bugId}`);
  return response.data;
}

export async function toggleAdminReviewVisibility(reviewId, isPublic) {
  const response = await api.patch(`/api/admin/reviews/${reviewId}/visibility`, { isPublic });
  return response.data;
}

export async function deleteAdminReview(reviewId) {
  const response = await api.delete(`/api/admin/reviews/${reviewId}`);
  return response.data;
}
