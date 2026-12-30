import { api, apiBaseURL } from "../../../services/apiClient";

export const getReportJobStatus = async (jobId) => {
  const response = await api.get(`/api/interview/jobs/${jobId}`);
  return response.data;
};

async function pollJobUntilComplete(jobId, onProgress) {
  const deadline = Date.now() + 120_000;

  while (Date.now() < deadline) {
    const data = await getReportJobStatus(jobId);
    const job = data?.job;
    if (!job) {
      throw new Error("Unable to fetch report generation status.");
    }

    onProgress?.(job);

    if (job.status === "completed" && job.reportId) {
      return {
        interviewReport: { _id: job.reportId },
        cacheHit: Boolean(job.cacheHit),
      };
    }

    if (job.status === "failed") {
      throw new Error(job.errorMessage || "Unable to generate the report. Please try again.");
    }

    await new Promise((resolve) => setTimeout(resolve, 1200));
  }

  throw new Error("Report generation timed out. Check Report History shortly.");
}

function streamJobUntilComplete(jobId, onProgress) {
  if (typeof window === "undefined" || typeof window.EventSource !== "function") {
    return pollJobUntilComplete(jobId, onProgress);
  }

  return new Promise((resolve, reject) => {
    const streamUrl = `${apiBaseURL}/api/interview/jobs/${jobId}/stream`;
    const eventSource = new window.EventSource(streamUrl, { withCredentials: true });
    let settled = false;

    const cleanup = () => {
      eventSource.close();
    };

    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      pollJobUntilComplete(jobId, onProgress).then(resolve, reject);
    }, 95_000);

    eventSource.addEventListener("progress", (event) => {
      if (settled) return;
      try {
        const job = JSON.parse(event.data);
        onProgress?.(job);

        if (job.status === "completed" && job.reportId) {
          settled = true;
          clearTimeout(timeout);
          cleanup();
          resolve({
            interviewReport: { _id: job.reportId },
            cacheHit: Boolean(job.cacheHit),
          });
        } else if (job.status === "failed") {
          settled = true;
          clearTimeout(timeout);
          cleanup();
          reject(
            new Error(job.errorMessage || "Unable to generate the report. Please try again.")
          );
        }
      } catch {
        // Ignore malformed SSE event.
      }
    });

    eventSource.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      cleanup();
      pollJobUntilComplete(jobId, onProgress).then(resolve, reject);
    };
  });
}

export const generateInterviewReport = async ({
  jobDescription,
  selfDescription,
  resumeFile,
  experienceLevel = "fresher",
  focusMode = "full",
  useSavedResume = false,
  saveProfile = false,
  onProgress,
}) => {
  const formData = new FormData();
  formData.append("jobDescription", jobDescription);
  formData.append("selfDescription", selfDescription);
  formData.append("experienceLevel", experienceLevel);
  formData.append("focusMode", focusMode);
  formData.append("useSavedResume", useSavedResume ? "true" : "false");
  formData.append("saveProfile", saveProfile ? "true" : "false");
  if (resumeFile) {
    formData.append("resume", resumeFile);
  }

  const response = await api.post("/api/interview", formData);
  const data = response.data;

  if (data?.interviewReport?._id) {
    onProgress?.({ progress: 100, stageMessage: "Interview report ready!" });
    return data;
  }

  if (!data?.jobId) {
    throw new Error("We could not queue your report. Please try again.");
  }

  onProgress?.({
    progress: data.progress ?? 5,
    stageMessage: data.stageMessage || "Queued for processing...",
  });

  return streamJobUntilComplete(data.jobId, onProgress);
};

export const getInterviewReportById = async (interviewId) => {
  const response = await api.get(`/api/interview/${interviewId}`);
  return response.data;
};

export const getAllInterviewReports = async ({ page = 1, limit = 20, q = "", cursor = "" } = {}) => {
  const params = { limit };
  if (cursor) {
    params.cursor = cursor;
  } else {
    params.page = page;
  }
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

export const getInterviewAnalytics = async () => {
  const response = await api.get("/api/interview/analytics");
  return response.data;
};

export const practiceMockQuestion = async (
  interviewId,
  { questionType, questionIndex, userAnswer }
) => {
  const response = await api.post(`/api/interview/${interviewId}/practice`, {
    questionType,
    questionIndex,
    userAnswer,
  });
  return response.data;
};
