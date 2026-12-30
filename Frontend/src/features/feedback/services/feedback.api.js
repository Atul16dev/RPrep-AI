import axios from "axios";
import { api } from "../../../services/apiClient";

export async function getPublicReviews({ rating = null, sort = "recent", page = 1, limit = 12 } = {}) {
  const params = { sort, page, limit };
  if (rating) params.rating = rating;
  const response = await api.get("/api/feedback/reviews", { params });
  return response.data;
}

export async function getMyReview() {
  const response = await api.get("/api/feedback/reviews/me");
  return response.data;
}

export async function saveReview(payload) {
  const response = await api.post("/api/feedback/reviews", payload);
  return response.data;
}

export async function deleteMyReview() {
  const response = await api.delete("/api/feedback/reviews/me");
  return response.data;
}

export async function getMyBugReports() {
  const response = await api.get("/api/feedback/bugs/me");
  return response.data;
}

export async function deleteBugReport(bugId) {
  const response = await api.delete(`/api/feedback/bugs/${bugId}`);
  return response.data;
}

async function uploadSingleFileDirectToCloudinary(file, signatureData, onProgress) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("api_key", signatureData.apiKey);
  formData.append("timestamp", String(signatureData.timestamp));
  formData.append("signature", signatureData.signature);
  formData.append("folder", signatureData.folder);

  const response = await axios.post(
    `https://api.cloudinary.com/v1_1/${signatureData.cloudName}/auto/upload`,
    formData,
    {
      timeout: 120_000,
      onUploadProgress: (evt) => {
        if (evt.total && typeof onProgress === "function") {
          onProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      },
    }
  );

  const data = response.data;
  return {
    url: data.secure_url,
    publicId: data.public_id,
    resourceType: data.resource_type === "video" ? "video" : "image",
    originalName: file.name || "attachment",
    mimeType: file.type || "",
    bytes: file.size || data.bytes || 0,
  };
}

export async function submitBugReport({
  title,
  category,
  severity,
  description,
  expectedBehavior,
  environment,
  files = [],
  onUploadProgress,
}) {
  if (files.length > 0) {
    let sigData = null;
    try {
      const sigRes = await api.post("/api/feedback/upload-signature");
      sigData = sigRes.data;
    } catch {
      sigData = null;
    }

    if (sigData?.enabled) {
      const uploadedAttachments = [];
      for (let i = 0; i < files.length; i += 1) {
        const uploaded = await uploadSingleFileDirectToCloudinary(
          files[i],
          sigData,
          (filePct) => {
            if (typeof onUploadProgress === "function") {
              const overall = Math.round(((i + filePct / 100) / files.length) * 100);
              onUploadProgress(overall);
            }
          }
        );
        uploadedAttachments.push(uploaded);
      }

      const response = await api.post("/api/feedback/bugs", {
        title,
        category,
        severity,
        description,
        expectedBehavior,
        attachments: uploadedAttachments,
        environment,
      });
      return response.data;
    }

    // Fallback: multipart upload through backend Multer middleware
    const formData = new FormData();
    formData.append("title", title);
    formData.append("category", category);
    formData.append("severity", severity);
    formData.append("description", description);
    if (expectedBehavior) formData.append("expectedBehavior", expectedBehavior);
    formData.append("environment", JSON.stringify(environment || {}));
    files.forEach((file) => {
      formData.append("files", file);
    });

    const response = await api.post("/api/feedback/bugs", formData, {
      timeout: 120_000,
      onUploadProgress: (evt) => {
        if (evt.total && typeof onUploadProgress === "function") {
          onUploadProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      },
    });
    return response.data;
  }

  const response = await api.post("/api/feedback/bugs", {
    title,
    category,
    severity,
    description,
    expectedBehavior,
    attachments: [],
    environment,
  });
  return response.data;
}
