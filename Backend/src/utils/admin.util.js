function getConfiguredAdminEmails() {
  return new Set(
    String(process.env.ADMIN_EMAILS || "")
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
  );
}

function resolveEffectiveRole(user) {
  if (!user) return "user";
  if (user.role === "admin") return "admin";
  const email = String(user.email || "").trim().toLowerCase();
  if (email && getConfiguredAdminEmails().has(email)) {
    return "admin";
  }
  return "user";
}

function isConfiguredAdminEmail(email) {
  const normalized = String(email || "").trim().toLowerCase();
  return Boolean(normalized && getConfiguredAdminEmails().has(normalized));
}

module.exports = {
  getConfiguredAdminEmails,
  resolveEffectiveRole,
  isConfiguredAdminEmail,
};
