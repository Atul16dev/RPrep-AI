import {
  getAllInterviewReports,
  getInterviewAnalytics,
  generateInterviewReport,
  getInterviewReportById,
  deleteInterviewReport,
} from "../services/interview.api";
import { useCallback, useContext, useState } from "react";
import { InterviewContext } from "../interview.context.definition";

export const useInterview = () => {
  const context = useContext(InterviewContext);

  if (!context) {
    throw new Error("useInterview must be used within an interviewProvider");
  }

  const {
    loading,
    setloading,
    report,
    setreport,
    reports,
    setreports,
    reportsPagination,
    setReportsPagination,
    historyError,
    setHistoryError,
  } = context;
  const setLoading = setloading;
  const [generationProgress, setGenerationProgress] = useState({
    progress: 0,
    stageMessage: "",
  });
  const [analytics, setAnalytics] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  const generateReport = async ({
    jobDescription,
    selfDescription,
    resumeFile,
    experienceLevel = "fresher",
    focusMode = "full",
    useSavedResume = false,
    saveProfile = false,
  }) => {
    setloading(true);
    setGenerationProgress({ progress: 5, stageMessage: "Uploading resume..." });
    let response = null;
    try {
      response = await generateInterviewReport({
        jobDescription,
        selfDescription,
        resumeFile,
        experienceLevel,
        focusMode,
        useSavedResume,
        saveProfile,
        onProgress: (jobUpdate) => {
          setGenerationProgress({
            progress: jobUpdate?.progress ?? 0,
            stageMessage: jobUpdate?.stageMessage || "Processing...",
          });
        },
      });
      setreport(response.interviewReport);
    } finally {
      setLoading(false);
    }

    return response;
  };

  const getReportById = async (interviewid) => {
    setLoading(true);
    let response = null;
    try {
      response = await getInterviewReportById(interviewid);
      setreport(response.interviewReport);
    } finally {
      setLoading(false);
    }

    return response?.interviewReport ?? null;
  };

  const getReports = useCallback(
    async (page = 1, search = "") => {
      setLoading(true);
      setHistoryError("");
      let response = null;
      try {
        response = await getAllInterviewReports({ page, q: search });
        setreports(Array.isArray(response?.interviewReports) ? response.interviewReports : []);
        setReportsPagination(
          response?.pagination || { page: 1, limit: 20, total: 0, totalPages: 0 }
        );
      } catch (error) {
        setHistoryError(
          error.response?.data?.message || "Unable to load your report history."
        );
      } finally {
        setLoading(false);
      }
      return Array.isArray(response?.interviewReports) ? response.interviewReports : [];
    },
    [setHistoryError, setLoading, setReportsPagination, setreports]
  );

  const deleteReport = useCallback(
    async (interviewId) => {
      await deleteInterviewReport(interviewId);
      setreports((prev) => prev.filter((item) => item._id !== interviewId));
      setReportsPagination((prev) => ({
        ...prev,
        total: Math.max(0, (prev?.total || 1) - 1),
      }));
    },
    [setReportsPagination, setreports]
  );

  const getAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
    try {
      const response = await getInterviewAnalytics();
      setAnalytics(response?.analytics || null);
      return response?.analytics || null;
    } catch {
      return null;
    } finally {
      setAnalyticsLoading(false);
    }
  }, []);

  return {
    loading,
    generationProgress,
    report,
    reports,
    reportsPagination,
    historyError,
    analytics,
    analyticsLoading,
    generateReport,
    getReportById,
    getReports,
    getAnalytics,
    deleteReport,
  };
};
