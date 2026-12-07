import { api } from "../../../services/apiClient";

export const generateInterviewReport = async ({
  jobDescription,
  selfDescription,
  resumeFile,
}) => {
  const formData = new FormData();
  formData.append("jobDescription", jobDescription);
  formData.append("selfDescription", selfDescription);
  formData.append("resume", resumeFile);

  const response = await api.post("/api/interview", formData);

  return response.data;
};

export const getInterviewReportById = async (interviewId) => {
  const response = await api.get(`/api/interview/${interviewId}`);
  return response.data;
};

export const getAllInterviewReports = async ({ page = 1, limit = 20, q = "" } = {}) => {
  const params = { page, limit };
  if (q && q.trim()) {
    params.q = q.trim();
  }
  const response = await api.get("/api/interview/", { params });
  return response.data;
};

export const deleteInterviewReport = async (interviewId) => {
  const response = await api.delete(`/api/interview/${interviewId}`);
  return response.data;
};

export const updateReportProgress = async (interviewId, completedTasks) => {
  const response = await api.patch(`/api/interview/${interviewId}/progress`, {
    completedTasks,
  });
  return response.data;
};
