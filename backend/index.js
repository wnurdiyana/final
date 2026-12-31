import express from "express";
import cors from "cors";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import ExcelJS from "exceljs";

const app = express();

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const allowedOrigins = [
  "https://particleswithoutborders.com",
  "https://www.particleswithoutborders.com",
  "https://final-roan-beta-76.vercel.app",
  process.env.FRONTEND_ORIGIN,
  "http://localhost:5173"
].filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin) || /\.vercel\.app$/.test(origin)) {
      return callback(null, true);
    }

    return callback(new Error(`Origin not allowed by CORS: ${origin}`));
  },
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));
app.options("*", cors());
app.use(express.json({ limit: "15mb" }));

const ABSTRACT_BUCKET = "abstracts";

// Registration IDs look like PWB26-001, PWB26-002, ... (two-digit year + running number).
async function generateRegistrationId() {
  const prefix = `PWB${String(new Date().getFullYear()).slice(-2)}-`;
  const { data, error } = await supabase
    .from("registrations")
    .select("id")
    .like("id", `${prefix}%`);

  if (error) {
    throw error;
  }

  const highest = (data || []).reduce((max, row) => {
    const number = Number(String(row.id).slice(prefix.length));
    return Number.isInteger(number) && number > max ? number : max;
  }, 0);

  return `${prefix}${String(highest + 1).padStart(3, "0")}`;
}

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function sanitizeFileName(fileName = "file") {
  return String(fileName)
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 140);
}

async function ensureAbstractBucket() {
  const { data: buckets, error: listError } = await supabase.storage.listBuckets();

  if (listError) {
    throw new Error(`Storage bucket lookup failed: ${listError.message}`);
  }

  if (buckets.some((bucket) => bucket.name === ABSTRACT_BUCKET)) {
    return;
  }

  const { error: createError } = await supabase.storage.createBucket(ABSTRACT_BUCKET, {
    public: false,
    fileSizeLimit: 10 * 1024 * 1024,
    allowedMimeTypes: [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ]
  });

  if (createError) {
    throw new Error(`Storage bucket creation failed: ${createError.message}`);
  }
}

async function uploadAbstractFile(registrationId, file) {
  if (!file?.data || !file?.name) {
    return null;
  }

  await ensureAbstractBucket();

  const fileBuffer = Buffer.from(String(file.data), "base64");

  if (fileBuffer.length > 10 * 1024 * 1024) {
    throw new Error("Abstract file is too large. Maximum size is 10 MB.");
  }

  const safeName = sanitizeFileName(file.name);
  const path = `${registrationId}/${Date.now()}-${safeName}`;
  const { error } = await supabase.storage
    .from(ABSTRACT_BUCKET)
    .upload(path, fileBuffer, {
      contentType: file.type || "application/octet-stream",
      upsert: true
    });

  if (error) {
    throw new Error(`Abstract upload failed: ${error.message}`);
  }

  return path;
}

async function logEmail({ registrationId, to, subject, status }) {
  try {
    await supabase.from("email_logs").insert({
      registration_id: registrationId,
      to_email: to,
      subject,
      status
    });
  } catch (logError) {
    console.error("Email log failed:", logError);
  }
}

async function sendConfirmationEmail(to, name, registrationId, category) {
  if (!process.env.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is not configured in Vercel environment variables.");
  }

  const isPresenter = String(category).toLowerCase().includes("presenter");
  const subject = `Registration Confirmed: ${registrationId} - Particles Without Borders 2027`;
  const safeName = escapeHtml(name);
  const safeRegistrationId = escapeHtml(registrationId);
  const safeCategory = escapeHtml(category);

  const roleText = isPresenter
    ? "Your presenter registration has been received."
    : "Your listener registration has been received.";

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px; color: #0f172a;">
      <h1 style="color: #0e7490; margin: 0 0 16px 0;">Registration Confirmed</h1>
      <p>Dear <strong>${safeName}</strong>,</p>
      <p>Thank you for registering for <strong>Particles Without Borders 2027</strong>. ${roleText}</p>
      <div style="background: #f0fdfa; border: 1px solid #99f6e4; border-radius: 12px; padding: 20px; margin: 24px 0;">
        <p style="margin: 0 0 8px 0;"><strong>Unique Registration ID:</strong> ${safeRegistrationId}</p>
        <p style="margin: 0 0 8px 0;"><strong>Category:</strong> ${safeCategory}</p>
        <p style="margin: 16px 0 0 0; font-size: 13px; color: #64748b;">Keep your registration ID for payment, invoice, and conference correspondence.</p>
      </div>
      <p>Your invoice, payment due date, and payment link will be sent to this email shortly. Abstract notifications will be sent separately.</p>
      <p>Questions? Email us at <a href="mailto:secretariat@particleswithoutborders.com">secretariat@particleswithoutborders.com</a></p>
      <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 32px 0;" />
      <p style="color: #94a3b8; font-size: 12px;">Particles Without Borders · Putrajaya, Malaysia · 27 & 28 September 2027</p>
    </div>
  `;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM_EMAIL || "Particles Without Borders <do-not-reply@particleswithoutborders.com>",
      to,
      subject,
      html
    })
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Resend email failed: ${details}`);
  }

  return { subject, html };
}

async function sendEmail({ to, subject, html }) {
  if (!process.env.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is not configured in Vercel environment variables.");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM_EMAIL || "Particles Without Borders <do-not-reply@particleswithoutborders.com>",
      to,
      subject,
      html
    })
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Resend email failed: ${details}`);
  }

  return { subject, html };
}

// ---------- Admin authentication ----------
// ADMIN_USERS: "adminId:password,otherId:otherPassword" (the starting passwords).
// ADMIN_EMAILS: "adminId:email@example.com,otherId:other@example.com" (where reset links go).
// A password set through "Forgot password" is stored (hashed) in the Supabase
// table admin_credentials and takes priority over the password in ADMIN_USERS.

function parseAdminPairs(value = "") {
  const map = new Map();
  for (const entry of String(value).split(",").map((e) => e.trim()).filter(Boolean)) {
    const separator = entry.indexOf(":");
    if (separator === -1) continue;
    map.set(entry.slice(0, separator).trim(), entry.slice(separator + 1));
  }
  return map;
}

function getEnvAdmins() {
  return parseAdminPairs(process.env.ADMIN_USERS);
}

function getAdminEmails() {
  const emails = parseAdminPairs(process.env.ADMIN_EMAILS);
  for (const [id, email] of emails) emails.set(id, email.trim().toLowerCase());
  return emails;
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

function verifyPasswordHash(password, stored) {
  const [scheme, salt, hash] = String(stored).split(":");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64).toString("hex");
  return safeEqual(candidate, hash);
}

async function getStoredAdminHash(adminId) {
  try {
    const { data, error } = await supabase
      .from("admin_credentials")
      .select("password_hash")
      .eq("admin_id", adminId)
      .maybeSingle();
    if (error || !data) return null;
    return data.password_hash;
  } catch {
    return null;
  }
}

async function checkAdminPassword(adminId, password) {
  const envAdmins = getEnvAdmins();
  if (!envAdmins.has(adminId)) return false;

  const storedHash = await getStoredAdminHash(adminId);
  if (storedHash) return verifyPasswordHash(password, storedHash);

  return safeEqual(envAdmins.get(adminId), password);
}

// ADMIN_ROLES: "adminId:role,otherId:role" where role is super, submissions or finance.
// Admins not listed in ADMIN_ROLES are super admins (can do everything).
const ADMIN_ROLE_NAMES = ["super", "submissions", "finance"];

function getAdminRole(adminId) {
  const role = (parseAdminPairs(process.env.ADMIN_ROLES).get(adminId) || "").trim().toLowerCase();
  return ADMIN_ROLE_NAMES.includes(role) ? role : "super";
}

// Returns { id, role } for a valid admin token, otherwise null.
async function validateAdminToken(token) {
  if (process.env.ADMIN_USERS) {
    const decoded = Buffer.from(token || "", "base64").toString("utf8");
    const separator = decoded.indexOf(":");

    if (separator === -1) {
      return null;
    }

    const adminId = decoded.slice(0, separator);
    const ok = await checkAdminPassword(adminId, decoded.slice(separator + 1));
    return ok ? { id: adminId.trim(), role: getAdminRole(adminId.trim()) } : null;
  }

  return process.env.ADMIN_PASSWORD && safeEqual(token, process.env.ADMIN_PASSWORD)
    ? { id: "admin", role: "super" }
    : null;
}

async function requireAdmin(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");

  if (!process.env.ADMIN_USERS && !process.env.ADMIN_PASSWORD) {
    return res.status(500).json({ error: "ADMIN_USERS is not configured in Vercel environment variables." });
  }

  const admin = token ? await validateAdminToken(token) : null;
  if (!admin) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  req.admin = admin;
  next();
}

// Use after requireAdmin. Super admins always pass.
function allowRoles(...roles) {
  return (req, res, next) => {
    if (req.admin?.role === "super" || roles.includes(req.admin?.role)) {
      return next();
    }
    return res.status(403).json({ error: "Your admin role does not have access to this." });
  };
}

const SUBMISSIONS = allowRoles("submissions");
const FINANCE = allowRoles("finance");

// Reset links are signed, expire after 30 minutes, and stop working once the
// password has been changed (they include a fingerprint of the current password).
const RESET_LINK_MINUTES = 30;

function getResetSecret() {
  return process.env.ADMIN_RESET_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
}

async function getPasswordFingerprint(adminId) {
  const current = (await getStoredAdminHash(adminId)) || getEnvAdmins().get(adminId) || "";
  return crypto.createHash("sha256").update(`${adminId}:${current}`).digest("hex").slice(0, 16);
}

function signResetPayload(payload) {
  return crypto.createHmac("sha256", getResetSecret()).update(payload).digest("base64url");
}

async function createResetToken(adminId) {
  const payload = Buffer.from(JSON.stringify({
    a: adminId,
    e: Date.now() + RESET_LINK_MINUTES * 60 * 1000,
    f: await getPasswordFingerprint(adminId)
  })).toString("base64url");
  return `${payload}.${signResetPayload(payload)}`;
}

async function readResetToken(token = "") {
  const [payload, signature] = String(token).split(".");
  if (!payload || !signature || !getResetSecret()) return null;
  if (!safeEqual(signResetPayload(payload), signature)) return null;

  let data;
  try {
    data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  if (!data?.a || typeof data.e !== "number" || Date.now() > data.e) return null;
  if (!getEnvAdmins().has(data.a)) return null;
  if (data.f !== (await getPasswordFingerprint(data.a))) return null;
  return data.a;
}

function getSiteUrl(req) {
  if (process.env.PUBLIC_SITE_URL) return process.env.PUBLIC_SITE_URL.replace(/\/$/, "");
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) return origin;
  return "https://particleswithoutborders.com";
}

app.post("/api/admin/forgot", async (req, res) => {
  const genericReply = {
    ok: true,
    message: "If that email belongs to an admin, a message with the admin ID and a reset link has been sent."
  };
  const email = String(req.body?.email || "").trim().toLowerCase();

  if (!email) {
    return res.status(400).json({ error: "Please enter your email address." });
  }

  const envAdmins = getEnvAdmins();
  const matchingIds = [...getAdminEmails()]
    .filter(([id, adminEmail]) => adminEmail === email && envAdmins.has(id))
    .map(([id]) => id);

  if (matchingIds.length === 0) {
    return res.json(genericReply);
  }

  try {
    const siteUrl = getSiteUrl(req);
    const rows = [];
    for (const id of matchingIds) {
      const link = `${siteUrl}/admin?reset=${encodeURIComponent(await createResetToken(id))}`;
      rows.push(`
        <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 20px; margin: 16px 0;">
          <p style="margin: 0 0 12px 0;"><strong>Admin ID:</strong> ${escapeHtml(id)}</p>
          <a href="${escapeHtml(link)}" style="display: inline-block; background: #0e7490; color: #ffffff; padding: 10px 16px; border-radius: 999px; text-decoration: none; font-weight: 700;">Set a new password</a>
        </div>`);
    }

    await sendEmail({
      to: email,
      subject: "Admin login help - Particles Without Borders",
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px; color: #0f172a;">
          <h1 style="color: #0e7490; margin: 0 0 16px 0;">Admin login help</h1>
          <p>Someone asked for help signing in to the Particles Without Borders admin dashboard with this email address.</p>
          ${rows.join("")}
          <p>If you only forgot your admin ID, you can ignore the button and sign in with your current password.</p>
          <p style="color: #64748b; font-size: 13px;">The reset link works for ${RESET_LINK_MINUTES} minutes and only once. If you did not ask for this, you can ignore this email; your password will not change.</p>
        </div>`
    });
  } catch (err) {
    console.error("Admin reset email failed:", err);
    return res.status(500).json({ error: "Could not send the email. Please try again later." });
  }

  res.json(genericReply);
});

app.post("/api/admin/reset", async (req, res) => {
  const password = String(req.body?.password || "");
  const adminId = await readResetToken(req.body?.token);

  if (!adminId) {
    return res.status(400).json({ error: "This reset link is invalid or has expired. Please request a new one." });
  }

  if (password.length < 10) {
    return res.status(400).json({ error: "The new password must be at least 10 characters long." });
  }

  const { error } = await supabase
    .from("admin_credentials")
    .upsert({ admin_id: adminId, password_hash: hashPassword(password), updated_at: new Date().toISOString() });

  if (error) {
    console.error("Admin password save failed:", error);
    return res.status(500).json({
      error: "Could not save the new password. Make sure the admin_credentials table exists in Supabase."
    });
  }

  res.json({ ok: true, adminId });
});

// Fees in MYR. Keep in step with CATEGORIES in src/pages/Home.tsx.
const FEES = {
  industry: { presenter: { early: 600, regular: 700 }, participant: { early: 500, regular: 600 } },
  academician: { presenter: { early: 500, regular: 600 }, participant: { early: 400, regular: 500 } },
  student: { presenter: { early: 300, regular: 400 } }
};
// First moment after 31 July 2027 in Malaysia.
const EARLY_BIRD_END = new Date("2027-08-01T00:00:00+08:00");

// The early bird fee depends on when the person registered, not on when the invoice is sent.
function getInvoiceAmount(registration) {
  const category = String(registration.category || "").toLowerCase();
  const fees = Object.entries(FEES).find(([name]) => category.includes(name))?.[1];
  if (!fees) return 0;

  // Older registrations say "listener" instead of "participant".
  const isParticipant = /participant|listener/.test(category)
    || (!category.includes("presenter") && /participant|listener/i.test(registration.sub_role || ""));
  const fee = (isParticipant && fees.participant) || fees.presenter;
  const registeredAt = registration.created_at ? new Date(registration.created_at) : new Date();
  return registeredAt < EARLY_BIRD_END ? fee.early : fee.regular;
}

function buildInvoiceEmail(registration, invoice) {
  const safeName = escapeHtml(registration.name);
  const safeRegistrationId = escapeHtml(registration.id);
  const safeCategory = escapeHtml(registration.category);
  const safeInvoiceId = escapeHtml(invoice.id);
  const amountText = invoice.amount ? `MYR ${Number(invoice.amount).toFixed(2)}` : "To be confirmed";
  const safeAmount = escapeHtml(amountText);
  const paymentLink = process.env.PAYMENT_LINK || process.env.TOYYIBPAY_PAYMENT_LINK || "";
  const dueDate = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  const dueDateText = dueDate.toLocaleDateString("en-MY", {
    year: "numeric",
    month: "long",
    day: "numeric"
  });
  const paymentBlock = paymentLink
    ? `<p style="margin: 20px 0;"><a href="${escapeHtml(paymentLink)}" style="display: inline-block; background: #0e7490; color: #ffffff; padding: 12px 18px; border-radius: 999px; text-decoration: none; font-weight: 700;">Pay Online</a></p>`
    : `<p style="margin: 20px 0; color: #b45309;">Payment link is not configured yet. The secretariat will send payment instructions separately.</p>`;
  const subject = `Invoice ${invoice.id} - Particles Without Borders 2027`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px; color: #0f172a;">
      <h1 style="color: #0e7490; margin: 0 0 16px 0;">Conference Invoice</h1>
      <p>Dear <strong>${safeName}</strong>,</p>
      <p>Thank you for registering for <strong>Particles Without Borders 2027</strong>. Your invoice details are below.</p>
      <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 20px; margin: 24px 0;">
        <p style="margin: 0 0 8px 0;"><strong>Invoice ID:</strong> ${safeInvoiceId}</p>
        <p style="margin: 0 0 8px 0;"><strong>Registration ID:</strong> ${safeRegistrationId}</p>
        <p style="margin: 0 0 8px 0;"><strong>Category:</strong> ${safeCategory}</p>
        <p style="margin: 0 0 8px 0;"><strong>Amount:</strong> ${safeAmount}</p>
        <p style="margin: 0;"><strong>Payment Due Date:</strong> ${escapeHtml(dueDateText)}</p>
      </div>
      ${paymentBlock}
      <p>Please keep your invoice ID and registration ID for payment reference.</p>
      <p>Questions? Email us at <a href="mailto:secretariat@particleswithoutborders.com">secretariat@particleswithoutborders.com</a></p>
      <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 32px 0;" />
      <p style="color: #94a3b8; font-size: 12px;">Particles Without Borders · Putrajaya, Malaysia · 27 & 28 September 2027</p>
    </div>
  `;

  return { subject, html };
}

app.post("/api/registrations", async (req, res) => {
  const {
    name,
    email,
    category,
    subRole,
    affiliation,
    country,
    theme,
    paperTitle,
    keywords,
    dietary,
    visa,
    chairperson,
    paymentStatus,
    abstractFile,
    studentIdFile
  } = req.body;

  if (!name || !email || !category) {
    return res.status(400).json({ error: "name, email and category are required." });
  }

  let id;
  try {
    const { data: existingRegistration, error: existingRegistrationError } = await supabase
      .from("registrations")
      .select("*")
      .eq("email", email)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingRegistrationError) {
      throw existingRegistrationError;
    }

    if (existingRegistration) {
      try {
        const emailContent = await sendConfirmationEmail(
          email,
          existingRegistration.name || name,
          existingRegistration.id,
          existingRegistration.category || category
        );

        await logEmail({
          registrationId: existingRegistration.id,
          to: email,
          subject: emailContent.subject,
          status: "sent"
        });
      } catch (emailError) {
        await logEmail({
          registrationId: existingRegistration.id,
          to: email,
          subject: `Registration Confirmed: ${existingRegistration.id}`,
          status: "failed"
        });
        throw emailError;
      }

      return res.json({
        ok: true,
        resent: true,
        registration: { id: existingRegistration.id }
      });
    }

    id = await generateRegistrationId();
    const abstractPath = await uploadAbstractFile(id, abstractFile);
    const registrationRow = {
        id,
        name,
        email,
        category,
        affiliation,
        country,
        theme,
        sub_role: subRole,
        paper_title: paperTitle,
        keywords,
        dietary,
        visa,
        chairperson,
        payment_status: paymentStatus || "Pending",
        abstract_file: abstractPath || abstractFile?.name || null,
        student_id_file: studentIdFile
      };

    // Two people registering at the same moment could get the same number;
    // if so, take the next free number and try again.
    let dbError = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      ({ error: dbError } = await supabase.from("registrations").insert(registrationRow));
      if (dbError?.code !== "23505") break;
      id = await generateRegistrationId();
      registrationRow.id = id;
    }

    if (dbError) {
      throw dbError;
    }

    try {
      const emailContent = await sendConfirmationEmail(email, name, id, category);
      await logEmail({
        registrationId: id,
        to: email,
        subject: emailContent.subject,
        status: "sent"
      });
    } catch (emailError) {
      await logEmail({
        registrationId: id,
        to: email,
        subject: `Registration Confirmed: ${id}`,
        status: "failed"
      });
      throw emailError;
    }

    res.json({ ok: true, registration: { id } });
  } catch (err) {
    console.error("Registration Error:", err);
    return res.status(500).json({ error: err.message || "Registration failed" });
  }
});

app.get("/api/admin/registrations", requireAdmin, async (req, res) => {
  const { data, error } = await supabase
    .from("registrations")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    return res.status(500).json({ error: error.message });
  }

  res.json({ registrations: data || [] });
});

app.get("/api/admin/registrations/:id/abstract", requireAdmin, SUBMISSIONS, async (req, res) => {
  const registrationId = req.params.id;

  const { data: registration, error: fetchError } = await supabase
    .from("registrations")
    .select("abstract_file")
    .eq("id", registrationId)
    .single();

  if (fetchError || !registration) {
    return res.status(404).json({ error: fetchError?.message || "Registration not found" });
  }

  if (!registration.abstract_file) {
    return res.status(404).json({ error: "No abstract file uploaded for this registration." });
  }

  const { data, error } = await supabase.storage
    .from(ABSTRACT_BUCKET)
    .createSignedUrl(registration.abstract_file, 60 * 10);

  if (error) {
    return res.status(500).json({ error: error.message });
  }

  res.json({ url: data.signedUrl });
});

app.post("/api/admin/registrations/:id/invoice", requireAdmin, FINANCE, async (req, res) => {
  const registrationId = req.params.id;

  const { data: registration, error: fetchError } = await supabase
    .from("registrations")
    .select("*")
    .eq("id", registrationId)
    .single();

  if (fetchError || !registration) {
    return res.status(404).json({ error: fetchError?.message || "Registration not found" });
  }

  // Resending keeps the amount the person was already invoiced.
  const { data: previousInvoices, error: previousError } = await supabase
    .from("invoices")
    .select("*")
    .eq("registration_id", registration.id);

  if (previousError) {
    return res.status(500).json({ error: previousError.message });
  }

  const previousInvoice = (previousInvoices || [])
    .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")))[0];

  const invoice = {
    id: `INV-${new Date().getFullYear()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
    registration_id: registration.id,
    amount: Number(previousInvoice?.amount) || getInvoiceAmount(registration),
    status: "Sent"
  };

  const { error: invoiceError } = await supabase.from("invoices").insert(invoice);

  if (invoiceError) {
    return res.status(500).json({ error: invoiceError.message });
  }

  const emailContent = buildInvoiceEmail(registration, invoice);

  try {
    await sendEmail({
      to: registration.email,
      subject: emailContent.subject,
      html: emailContent.html
    });

    await supabase
      .from("registrations")
      .update({
        invoice_id: invoice.id,
        invoice_sent: true,
        // Resending an invoice to someone who has paid must not undo the payment.
        payment_status: registration.payment_status === "Paid" ? "Paid" : "Invoice Sent"
      })
      .eq("id", registration.id);

    await logEmail({
      registrationId: registration.id,
      to: registration.email,
      subject: emailContent.subject,
      status: "sent"
    });

    res.json({ ok: true, invoice, emailContent });
  } catch (err) {
    await logEmail({
      registrationId: registration.id,
      to: registration.email,
      subject: emailContent.subject,
      status: "failed"
    });

    return res.status(500).json({ error: err.message || "Invoice email failed" });
  }
});

app.post("/api/admin/registrations/:id/decision", requireAdmin, SUBMISSIONS, async (req, res) => {
  const registrationId = req.params.id;
  const decision = req.body.decision === "Rejected" ? "Rejected" : "Accepted";

  const { data: registration, error: fetchError } = await supabase
    .from("registrations")
    .select("*")
    .eq("id", registrationId)
    .single();

  if (fetchError || !registration) {
    return res.status(404).json({ error: fetchError?.message || "Registration not found" });
  }

  const subject = `Submission ${decision} - Particles Without Borders 2027`;
  const settings = await getSettings();
  const presentationBlock = decision === "Accepted" && isPresenter(registration)
    ? buildPresentationBlock(registration, settings)
    : "";
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px; color: #0f172a;">
      <h1 style="color: #0e7490; margin: 0 0 16px 0;">Submission ${escapeHtml(decision)}</h1>
      <p>Dear <strong>${escapeHtml(registration.name)}</strong>,</p>
      <p>Your submission for <strong>Particles Without Borders 2027</strong> has been marked as <strong>${escapeHtml(decision)}</strong>.</p>
      <p><strong>Registration ID:</strong> ${escapeHtml(registration.id)}</p>
      ${presentationBlock}
      <p>Questions? Email us at <a href="mailto:secretariat@particleswithoutborders.com">secretariat@particleswithoutborders.com</a></p>
    </div>
  `;

  try {
    await sendEmail({ to: registration.email, subject, html });
    await supabase
      .from("registrations")
      .update({ review_status: decision, decision_sent: true })
      .eq("id", registration.id);
    if (presentationBlock) {
      await markPresentationRequested(registration.id);
    }
    await logEmail({ registrationId: registration.id, to: registration.email, subject, status: "sent" });

    res.json({ ok: true, emailContent: { subject, html } });
  } catch (err) {
    await logEmail({ registrationId: registration.id, to: registration.email, subject, status: "failed" });
    return res.status(500).json({ error: err.message || "Decision email failed" });
  }
});

app.post("/api/admin/registrations/:id/custom-email", requireAdmin, async (req, res) => {
  const registrationId = req.params.id;
  const { subject, message } = req.body;

  if (!subject || !message) {
    return res.status(400).json({ error: "subject and message are required." });
  }

  const { data: registration, error: fetchError } = await supabase
    .from("registrations")
    .select("*")
    .eq("id", registrationId)
    .single();

  if (fetchError || !registration) {
    return res.status(404).json({ error: fetchError?.message || "Registration not found" });
  }

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px; color: #0f172a;">
      <p>Dear <strong>${escapeHtml(registration.name)}</strong>,</p>
      <p>${escapeHtml(message).replaceAll("\n", "<br />")}</p>
      <p><strong>Registration ID:</strong> ${escapeHtml(registration.id)}</p>
      <p>Questions? Email us at <a href="mailto:secretariat@particleswithoutborders.com">secretariat@particleswithoutborders.com</a></p>
    </div>
  `;

  try {
    await sendEmail({ to: registration.email, subject, html });
    await logEmail({ registrationId: registration.id, to: registration.email, subject, status: "sent" });
    res.json({ ok: true, emailContent: { subject, html } });
  } catch (err) {
    await logEmail({ registrationId: registration.id, to: registration.email, subject, status: "failed" });
    return res.status(500).json({ error: err.message || "Custom email failed" });
  }
});

// ── Visitor Counter & Analytics ──────────────────────────────────────────

const fallbackVisits = [];
let inMemoryVisitCount = 0;

function parseUserAgent(ua = "") {
  let device = "Desktop";
  if (/mobile|android|iphone|ipad|ipod/i.test(ua)) {
    device = /ipad|tablet/i.test(ua) ? "Tablet" : "Mobile";
  }

  let browser = "Browser";
  if (/edg\//i.test(ua)) browser = "Edge";
  else if (/chrome|crios/i.test(ua)) browser = "Chrome";
  else if (/firefox|fxios/i.test(ua)) browser = "Firefox";
  else if (/safari/i.test(ua)) browser = "Safari";
  else if (/opera|opr/i.test(ua)) browser = "Opera";

  let os = "OS";
  if (/windows/i.test(ua)) os = "Windows";
  else if (/macintosh|mac os/i.test(ua)) os = "macOS";
  else if (/android/i.test(ua)) os = "Android";
  else if (/iphone|ipad|ipod/i.test(ua)) os = "iOS";
  else if (/linux/i.test(ua)) os = "Linux";

  return { device, browser, os };
}

// ---------- Site settings (editable in the admin dashboard) ----------
// Stored in the Supabase table site_settings; environment variables are the fallback.
const SETTING_KEYS = ["presentation_upload_link", "presentation_due_date"];

async function getSettings() {
  const settings = {
    presentation_upload_link: process.env.PRESENTATION_UPLOAD_LINK || "",
    presentation_due_date: process.env.PRESENTATION_DUE_DATE || ""
  };
  try {
    const { data, error } = await supabase.from("site_settings").select("key, value").in("key", SETTING_KEYS);
    if (!error) {
      for (const row of data || []) {
        if (row.value) settings[row.key] = row.value;
      }
    }
  } catch {}
  return settings;
}

app.get("/api/admin/me", requireAdmin, (req, res) => {
  res.json({ id: req.admin.id, role: req.admin.role });
});

app.get("/api/admin/settings", requireAdmin, async (req, res) => {
  res.json({ settings: await getSettings() });
});

app.post("/api/admin/settings", requireAdmin, allowRoles(), async (req, res) => {
  const rows = SETTING_KEYS
    .filter((key) => typeof req.body?.[key] === "string")
    .map((key) => ({ key, value: req.body[key].trim().slice(0, 500), updated_at: new Date().toISOString() }));

  const link = rows.find((r) => r.key === "presentation_upload_link")?.value;
  if (link && !/^https:\/\//i.test(link)) {
    return res.status(400).json({ error: "The upload link must start with https://" });
  }

  const { error } = await supabase.from("site_settings").upsert(rows);
  if (error) {
    return res.status(500).json({ error: reviewTableMissing(error) ? "The site_settings table is missing. Run supabase/setup.sql in Supabase." : error.message });
  }
  res.json({ ok: true, settings: await getSettings() });
});

// ---------- Presentation files ----------
// Presenters upload slides to a shared folder (e.g. a Dropbox file request);
// the link and due date come from the Settings tab.

function isPresenter(registration) {
  return registration.sub_role === "presenter" || !!registration.paper_title;
}

function buildPresentationBlock(registration, settings) {
  const link = settings.presentation_upload_link;
  const due = settings.presentation_due_date;
  const surname = String(registration.name || "").trim().split(/\s+/).pop() || "Name";
  const fileName = `${registration.id}_${surname.replace(/[^a-zA-Z0-9-]/g, "")}`;

  return `
      <div style="background: #ecfeff; border: 1px solid #a5f3fc; border-radius: 12px; padding: 20px; margin: 24px 0;">
        <p style="margin: 0 0 8px 0; font-weight: 700; color: #0e7490;">Upload your presentation file</p>
        <p style="margin: 0 0 8px 0;">Please upload your presentation slides (PowerPoint or PDF)${due ? ` by <strong>${escapeHtml(due)}</strong>` : ""}.</p>
        <p style="margin: 0 0 12px 0;">Name your file <strong>${escapeHtml(fileName)}</strong> (for example ${escapeHtml(fileName)}.pptx) so we can match it to your registration.</p>
        ${link
          ? `<a href="${escapeHtml(link)}" style="display: inline-block; background: #0e7490; color: #ffffff; padding: 12px 18px; border-radius: 999px; text-decoration: none; font-weight: 700;">Upload presentation</a>`
          : `<p style="margin: 0; color: #b45309;">The upload link will be sent to you separately.</p>`}
      </div>`;
}

async function markPresentationRequested(registrationId) {
  try {
    await supabase
      .from("registrations")
      .update({ presentation_requested_at: new Date().toISOString() })
      .eq("id", registrationId);
  } catch {}
}

app.post("/api/admin/registrations/:id/request-presentation", requireAdmin, SUBMISSIONS, async (req, res) => {
  const { data: registration } = await supabase
    .from("registrations")
    .select("*")
    .eq("id", req.params.id)
    .maybeSingle();

  if (!registration) {
    return res.status(404).json({ error: "Registration not found." });
  }

  const settings = await getSettings();
  if (!settings.presentation_upload_link) {
    return res.status(400).json({ error: "Set the presentation upload link in the Settings tab first." });
  }

  const subject = `Please upload your presentation - ${registration.id} - Particles Without Borders 2027`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px; color: #0f172a;">
      <h1 style="color: #0e7490; margin: 0 0 16px 0;">Presentation file</h1>
      <p>Dear <strong>${escapeHtml(registration.name)}</strong>,</p>
      <p>Thank you for presenting at <strong>Particles Without Borders 2027</strong>. Your paper is <strong>"${escapeHtml(registration.paper_title || "")}"</strong> (${escapeHtml(registration.id)}).</p>
      ${buildPresentationBlock(registration, settings)}
      <p>If you have already uploaded your file, you can ignore this email.</p>
      <p>Questions? Email us at <a href="mailto:secretariat@particleswithoutborders.com">secretariat@particleswithoutborders.com</a></p>
    </div>`;

  try {
    await sendEmail({ to: registration.email, subject, html });
    await logEmail({ registrationId: registration.id, to: registration.email, subject, status: "sent" });
  } catch (err) {
    await logEmail({ registrationId: registration.id, to: registration.email, subject, status: "failed" });
    return res.status(500).json({ error: err.message || "Email failed" });
  }

  await markPresentationRequested(registration.id);
  res.json({ ok: true, emailContent: { subject, html } });
});

app.post("/api/admin/registrations/:id/presentation-received", requireAdmin, SUBMISSIONS, async (req, res) => {
  const received = req.body?.received !== false;
  const { error } = await supabase
    .from("registrations")
    .update({ presentation_received_at: received ? new Date().toISOString() : null })
    .eq("id", req.params.id);

  if (error) {
    return res.status(500).json({
      error: /presentation_received_at/.test(error.message || "")
        ? "Run supabase/setup.sql in Supabase first (it adds the slides-received column)."
        : error.message
    });
  }
  res.json({ ok: true });
});

// ---------- Excel export ----------

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date;
}

function styleSheet(sheet) {
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0E7490" } };
  header.alignment = { vertical: "middle", wrapText: true };
  header.height = 30;
  sheet.views = [{ state: "frozen", ySplit: 1, xSplit: 1 }];
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheet.columnCount } };
  sheet.eachRow((row, number) => {
    if (number > 1) row.alignment = { vertical: "top", wrapText: true };
  });
}

// Supabase returns at most 1000 rows per request, so read page by page.
async function fetchAllRows(table, columns = "*") {
  const pageSize = 1000;
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) return { data: null, error };
    rows.push(...(data || []));
    if (!data || data.length < pageSize) return { data: rows, error: null };
  }
}

const REGISTRATION_COLUMNS = [
  { header: "Registration ID", key: "id", width: 18 },
  { header: "Registered on", key: "created", width: 14, style: { numFmt: "dd/mm/yyyy" } },
  { header: "Name", key: "name", width: 26 },
  { header: "Email", key: "email", width: 30 },
  { header: "Affiliation", key: "affiliation", width: 30 },
  { header: "Country", key: "country", width: 14 },
  { header: "Category", key: "category", width: 26 },
  { header: "Presenter / Participant", key: "role", width: 12 },
  { header: "Theme", key: "theme", width: 24 },
  { header: "Paper title", key: "title", width: 40 },
  { header: "Keywords", key: "keywords", width: 26 },
  { header: "Abstract uploaded", key: "abstract", width: 11 },
  { header: "Reviewers assigned", key: "assigned", width: 11 },
  { header: "Reviews submitted", key: "submitted", width: 11 },
  { header: "Review progress", key: "progress", width: 18 },
  { header: "Reviewer recommendations", key: "recommendations", width: 34 },
  { header: "Decision", key: "decision", width: 12 },
  { header: "Decision emailed", key: "decisionSent", width: 10 },
  { header: "Invoice ID", key: "invoiceId", width: 22 },
  { header: "Invoice amount (MYR)", key: "amount", width: 12, style: { numFmt: "#,##0.00" } },
  { header: "Invoice sent", key: "invoiceSent", width: 10 },
  { header: "Payment status", key: "payment", width: 14 },
  { header: "Slides requested on", key: "slidesRequested", width: 14, style: { numFmt: "dd/mm/yyyy" } },
  { header: "Slides received", key: "slidesReceived", width: 10 },
  { header: "Slides received on", key: "slidesReceivedOn", width: 14, style: { numFmt: "dd/mm/yyyy" } },
  { header: "Dietary", key: "dietary", width: 14 },
  { header: "Visa needed", key: "visa", width: 10 },
  { header: "Chairperson", key: "chair", width: 12 }
];

const REVIEW_COLUMNS = [
  { header: "Registration ID", key: "id", width: 18 },
  { header: "Paper title", key: "title", width: 40 },
  { header: "Reviewer", key: "reviewer", width: 24 },
  { header: "Reviewer email", key: "reviewerEmail", width: 28 },
  { header: "Status", key: "status", width: 12 },
  { header: "Recommendation", key: "recommendation", width: 24 },
  { header: "Comments for the author", key: "toAuthor", width: 60 },
  { header: "Confidential note to organisers", key: "toOrganizer", width: 40 },
  { header: "Assigned on", key: "assigned", width: 14, style: { numFmt: "dd/mm/yyyy" } },
  { header: "Submitted on", key: "submittedOn", width: 14, style: { numFmt: "dd/mm/yyyy" } },
  { header: "Sent to author on", key: "sent", width: 14, style: { numFmt: "dd/mm/yyyy" } }
];

// The tables behind both the Excel download and the Google Sheet.
async function buildExportTables() {
  const [registrationResult, invoiceResult, assignmentResult, reviewerResult] = await Promise.all([
    fetchAllRows("registrations"),
    fetchAllRows("invoices"),
    fetchAllRows("review_assignments"),
    fetchAllRows("reviewers", "id, name, email")
  ]);

  if (registrationResult.error) throw new Error(registrationResult.error.message);
  // Optional tables: if one does not exist, those columns are just left empty.
  for (const { error } of [invoiceResult, assignmentResult, reviewerResult]) {
    if (error && !reviewTableMissing(error)) throw new Error(error.message);
  }
  const registrations = registrationResult.data
    .sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")));
  const invoices = invoiceResult.data;
  const assignments = assignmentResult.data;
  const reviewers = reviewerResult.data;

  const latestInvoice = new Map();
  for (const invoice of invoices || []) {
    const current = latestInvoice.get(invoice.registration_id);
    if (!current || String(invoice.created_at || "") > String(current.created_at || "")) {
      latestInvoice.set(invoice.registration_id, invoice);
    }
  }
  const reviewerById = new Map((reviewers || []).map((r) => [r.id, r]));
  const reviewsByRegistration = new Map();
  for (const a of assignments || []) {
    if (!reviewsByRegistration.has(a.registration_id)) reviewsByRegistration.set(a.registration_id, []);
    reviewsByRegistration.get(a.registration_id).push(a);
  }

  const registrationRows = [];
  for (const r of registrations || []) {
    const isPres = isPresenter(r);
    const reviews = reviewsByRegistration.get(r.id) || [];
    const submitted = reviews.filter((a) => a.status === "Submitted");
    const invoice = latestInvoice.get(r.id);
    let progress = "";
    if (isPres) {
      if (reviews.length === 0) progress = "Not assigned";
      else if (submitted.length < reviews.length) progress = "Under review";
      else progress = "Reviews complete";
    }

    registrationRows.push({
      id: r.id,
      created: formatDate(r.created_at),
      name: r.name || "",
      email: r.email || "",
      affiliation: r.affiliation || "",
      country: r.country || "",
      category: r.category || "",
      role: isPres ? "Presenter" : "Participant",
      theme: r.theme || "",
      title: r.paper_title || "",
      keywords: r.keywords || "",
      abstract: isPres ? (r.abstract_file ? "Yes" : "No") : "",
      assigned: isPres ? reviews.length : "",
      submitted: isPres ? submitted.length : "",
      progress,
      recommendations: submitted.map((a) => a.recommendation).filter(Boolean).join("; "),
      decision: r.review_status || (isPres ? "Pending" : ""),
      decisionSent: r.decision_sent ? "Yes" : "No",
      invoiceId: invoice?.id || r.invoice_id || "",
      amount: invoice?.amount ?? "",
      invoiceSent: r.invoice_sent ? "Yes" : "No",
      payment: r.payment_status || "Pending",
      slidesRequested: formatDate(r.presentation_requested_at),
      slidesReceived: isPres ? (r.presentation_received_at ? "Yes" : "No") : "",
      slidesReceivedOn: formatDate(r.presentation_received_at),
      dietary: r.dietary || "",
      visa: r.visa || "",
      chair: r.chairperson || ""
    });
  }

  const reviewRows = [];
  const titleById = new Map((registrations || []).map((r) => [r.id, r.paper_title || ""]));
  for (const a of assignments || []) {
    const reviewer = reviewerById.get(a.reviewer_id);
    reviewRows.push({
      id: a.registration_id,
      title: titleById.get(a.registration_id) || "",
      reviewer: reviewer?.name || "",
      reviewerEmail: reviewer?.email || "",
      status: a.status === "Submitted" ? "Submitted" : "Awaiting review",
      recommendation: a.recommendation || "",
      toAuthor: a.comments_to_author || "",
      toOrganizer: a.comments_to_organizer || "",
      assigned: formatDate(a.assigned_at),
      submittedOn: formatDate(a.submitted_at),
      sent: formatDate(a.sent_to_author_at)
    });
  }

  return [
    { name: "Registrations", columns: REGISTRATION_COLUMNS, rows: registrationRows },
    { name: "Reviews", columns: REVIEW_COLUMNS, rows: reviewRows }
  ];
}

app.get("/api/admin/export", requireAdmin, SUBMISSIONS, async (req, res) => {
  let tables;
  try {
    tables = await buildExportTables();
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Particles Without Borders admin";
  workbook.created = new Date();
  for (const table of tables) {
    const sheet = workbook.addWorksheet(table.name);
    sheet.columns = table.columns.map((column) => ({ ...column }));
    sheet.addRows(table.rows);
    styleSheet(sheet);
  }

  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="PWB-registrations-${stamp}.xlsx"`);
  res.send(Buffer.from(await workbook.xlsx.writeBuffer()));
});

// ---------- Google Sheet ----------
// A script inside the organiser's own Google Sheet reads /api/google-sheet every
// few minutes with a secret key. The key is created in the Settings tab, shown
// once, and only its hash is stored. It can read the tables above, nothing else.
const SHEET_KEY = "google_sheet_key_hash";
const SHEET_ID = "google_sheet_id";
const SHEET_LAST_SYNC = "google_sheet_last_sync";

function hashSheetKey(key) {
  return crypto.createHash("sha256").update(String(key)).digest("hex");
}

async function getSheetSettings() {
  const { data, error } = await supabase
    .from("site_settings")
    .select("key, value")
    .in("key", [SHEET_KEY, SHEET_ID, SHEET_LAST_SYNC]);
  if (error) {
    throw new Error(reviewTableMissing(error)
      ? "The site_settings table is missing. Run supabase/setup.sql in Supabase."
      : error.message);
  }
  return Object.fromEntries((data || []).map((row) => [row.key, row.value || ""]));
}

async function saveSheetSettings(values) {
  const updatedAt = new Date().toISOString();
  const { error } = await supabase
    .from("site_settings")
    .upsert(Object.entries(values).map(([key, value]) => ({ key, value, updated_at: updatedAt })));
  if (error) throw new Error(error.message);
}

app.get("/api/admin/google-sheet", requireAdmin, SUBMISSIONS, async (req, res) => {
  try {
    const saved = await getSheetSettings();
    res.json({
      hasKey: !!saved[SHEET_KEY],
      url: saved[SHEET_KEY] && saved[SHEET_ID] ? `https://docs.google.com/spreadsheets/d/${saved[SHEET_ID]}/edit` : "",
      lastSync: saved[SHEET_LAST_SYNC] || ""
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Creating a new key stops any older one from working.
app.post("/api/admin/google-sheet/key", requireAdmin, allowRoles(), async (req, res) => {
  const key = crypto.randomBytes(32).toString("base64url");
  try {
    await saveSheetSettings({ [SHEET_KEY]: hashSheetKey(key), [SHEET_ID]: "", [SHEET_LAST_SYNC]: "" });
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, key });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/admin/google-sheet/disconnect", requireAdmin, allowRoles(), async (req, res) => {
  try {
    await saveSheetSettings({ [SHEET_KEY]: "", [SHEET_ID]: "", [SHEET_LAST_SYNC]: "" });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/google-sheet", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const key = req.headers.authorization?.replace(/^Bearer\s+/i, "") || "";

  try {
    const saved = await getSheetSettings();
    if (!key || !saved[SHEET_KEY] || !safeEqual(hashSheetKey(key), saved[SHEET_KEY])) {
      return res.status(401).json({ error: "This Google Sheet is not connected. Create a new script in the admin Settings tab." });
    }

    const [registrations, reviews] = await buildExportTables();
    const toSheet = (table, options) => ({
      name: table.name,
      ...options,
      columns: table.columns.map((c) => ({
        header: c.header,
        width: c.width,
        format: c.style?.numFmt || "",
        isDate: /yyyy/.test(c.style?.numFmt || "")
      })),
      rows: table.rows.map((row) => table.columns.map((c) => row[c.key] ?? ""))
    });

    const sheetId = String(req.headers["x-sheet-id"] || "");
    await saveSheetSettings({
      [SHEET_LAST_SYNC]: new Date().toISOString(),
      ...(/^[A-Za-z0-9_-]{20,100}$/.test(sheetId) ? { [SHEET_ID]: sheetId } : {})
    });

    res.json({
      tables: [
        toSheet(registrations, { keyHeaders: ["Registration ID"], removeMissing: false }),
        // Reviewers can be unassigned in the dashboard, so those rows go away too.
        toSheet(reviews, { keyHeaders: ["Registration ID", "Reviewer email"], removeMissing: true })
      ]
    });
  } catch (err) {
    console.error("Google Sheet feed failed:", err);
    res.status(500).json({ error: err.message });
  }
});

// ---------- Payments ----------

app.post("/api/admin/registrations/:id/payment", requireAdmin, FINANCE, async (req, res) => {
  const paid = req.body?.paid !== false;
  const sendReceipt = paid && req.body?.sendReceipt !== false;

  const { data: registration } = await supabase
    .from("registrations")
    .select("*")
    .eq("id", req.params.id)
    .maybeSingle();

  if (!registration) {
    return res.status(404).json({ error: "Registration not found." });
  }

  const newStatus = paid ? "Paid" : (registration.invoice_sent ? "Invoice Sent" : "Pending");
  const { error } = await supabase
    .from("registrations")
    .update({ payment_status: newStatus })
    .eq("id", registration.id);

  if (error) {
    return res.status(500).json({ error: error.message });
  }

  if (!sendReceipt) {
    return res.json({ ok: true, paymentStatus: newStatus });
  }

  const { data: invoice } = await supabase
    .from("invoices")
    .select("*")
    .eq("registration_id", registration.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const amount = invoice?.amount ?? getInvoiceAmount(registration);
  const subject = `Payment received - ${registration.id} - Particles Without Borders 2027`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px; color: #0f172a;">
      <h1 style="color: #0e7490; margin: 0 0 16px 0;">Payment received</h1>
      <p>Dear <strong>${escapeHtml(registration.name)}</strong>,</p>
      <p>We have received your registration payment for <strong>Particles Without Borders 2027</strong>. Thank you.</p>
      <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 20px; margin: 24px 0;">
        <p style="margin: 0 0 8px 0;"><strong>Registration ID:</strong> ${escapeHtml(registration.id)}</p>
        ${invoice?.id || registration.invoice_id ? `<p style="margin: 0 0 8px 0;"><strong>Invoice ID:</strong> ${escapeHtml(invoice?.id || registration.invoice_id)}</p>` : ""}
        <p style="margin: 0 0 8px 0;"><strong>Category:</strong> ${escapeHtml(registration.category)}</p>
        ${amount ? `<p style="margin: 0 0 8px 0;"><strong>Amount:</strong> MYR ${Number(amount).toFixed(2)}</p>` : ""}
        <p style="margin: 0;"><strong>Date:</strong> ${escapeHtml(new Date().toLocaleDateString("en-MY", { year: "numeric", month: "long", day: "numeric" }))}</p>
      </div>
      <p>Please keep this email as your payment confirmation.</p>
      <p>Questions? Email us at <a href="mailto:secretariat@particleswithoutborders.com">secretariat@particleswithoutborders.com</a></p>
    </div>`;

  try {
    await sendEmail({ to: registration.email, subject, html });
    await logEmail({ registrationId: registration.id, to: registration.email, subject, status: "sent" });
  } catch (err) {
    await logEmail({ registrationId: registration.id, to: registration.email, subject, status: "failed" });
    return res.status(500).json({ error: `Marked as paid, but the receipt email failed: ${err.message}` });
  }

  res.json({ ok: true, paymentStatus: newStatus, emailContent: { subject, html } });
});

// ---------- Abstract review ----------
// Tables: reviewers, review_assignments (see supabase/setup.sql).
// Reviewers sign in with email + password and only ever see the abstracts
// assigned to them, without the author's name, email or affiliation.

const REVIEW_RECOMMENDATIONS = [
  "Accept",
  "Accept with minor revisions",
  "Major revisions required",
  "Reject"
];
const REVIEWER_SESSION_DAYS = 7;

function publicReviewer(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    affiliation: row.affiliation,
    expertise: row.expertise,
    active: row.active !== false,
    created_at: row.created_at
  };
}

function reviewerFingerprint(row) {
  return crypto.createHash("sha256").update(`${row.id}:${row.password_hash}`).digest("hex").slice(0, 16);
}

function createReviewerToken(row) {
  const payload = Buffer.from(JSON.stringify({
    t: "reviewer",
    r: row.id,
    e: Date.now() + REVIEWER_SESSION_DAYS * 24 * 60 * 60 * 1000,
    f: reviewerFingerprint(row)
  })).toString("base64url");
  return `${payload}.${signResetPayload(payload)}`;
}

async function requireReviewer(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "") || "";
  const [payload, signature] = token.split(".");

  if (!payload || !signature || !getResetSecret() || !safeEqual(signResetPayload(payload), signature)) {
    return res.status(401).json({ error: "Please sign in again." });
  }

  let data;
  try {
    data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return res.status(401).json({ error: "Please sign in again." });
  }

  if (data?.t !== "reviewer" || typeof data.e !== "number" || Date.now() > data.e) {
    return res.status(401).json({ error: "Your session has expired. Please sign in again." });
  }

  const { data: reviewer } = await supabase.from("reviewers").select("*").eq("id", data.r).maybeSingle();

  if (!reviewer || reviewer.active === false || reviewerFingerprint(reviewer) !== data.f) {
    return res.status(401).json({ error: "Please sign in again." });
  }

  req.reviewer = reviewer;
  next();
}

async function notifyAdmins(subject, html) {
  const recipients = [...new Set(getAdminEmails().values())];
  if (recipients.length === 0) return;
  try {
    await sendEmail({ to: recipients, subject, html });
  } catch (err) {
    console.error("Admin notification failed:", err);
  }
}

function reviewTableMissing(error) {
  return error && /relation .*does not exist|schema cache/i.test(error.message || "");
}

const REVIEW_SETUP_MESSAGE = "The reviewer tables are not set up yet. Run the reviewer setup SQL in Supabase.";

// --- Reviewer account ---

app.post("/api/reviewer/register", async (req, res) => {
  const name = String(req.body?.name || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  const affiliation = String(req.body?.affiliation || "").trim();
  const expertise = String(req.body?.expertise || "").trim();

  if (!name || !email || !password) {
    return res.status(400).json({ error: "Name, email and password are required." });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: "The password must be at least 8 characters long." });
  }

  const { data: reviewer, error } = await supabase
    .from("reviewers")
    .insert({ name, email, affiliation, expertise, password_hash: hashPassword(password) })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      return res.status(409).json({ error: "This email is already registered. Please sign in instead." });
    }
    console.error("Reviewer registration failed:", error);
    return res.status(500).json({ error: reviewTableMissing(error) ? REVIEW_SETUP_MESSAGE : "Registration failed. Please try again." });
  }

  await notifyAdmins(
    `New reviewer registered: ${name}`,
    `<div style="font-family: Arial, sans-serif;"><p>A new reviewer has registered on the Particles Without Borders website:</p>
      <p><strong>${escapeHtml(name)}</strong> (${escapeHtml(email)})<br/>${escapeHtml(affiliation || "—")}<br/>Expertise: ${escapeHtml(expertise || "—")}</p>
      <p>You can now assign abstracts to this reviewer from the admin dashboard.</p></div>`
  );

  res.json({ ok: true, token: createReviewerToken(reviewer), reviewer: publicReviewer(reviewer) });
});

app.post("/api/reviewer/login", async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");

  const { data: reviewer, error } = await supabase.from("reviewers").select("*").eq("email", email).maybeSingle();

  if (error && reviewTableMissing(error)) {
    return res.status(500).json({ error: REVIEW_SETUP_MESSAGE });
  }
  if (!reviewer || !verifyPasswordHash(password, reviewer.password_hash)) {
    return res.status(401).json({ error: "Incorrect email or password." });
  }
  if (reviewer.active === false) {
    return res.status(403).json({ error: "This reviewer account has been disabled. Please contact the secretariat." });
  }

  res.json({ ok: true, token: createReviewerToken(reviewer), reviewer: publicReviewer(reviewer) });
});

app.get("/api/reviewer/assignments", requireReviewer, async (req, res) => {
  const { data: assignments, error } = await supabase
    .from("review_assignments")
    .select("*")
    .eq("reviewer_id", req.reviewer.id)
    .order("assigned_at", { ascending: false });

  if (error) {
    return res.status(500).json({ error: error.message });
  }

  const ids = [...new Set((assignments || []).map((a) => a.registration_id))];
  let papers = [];
  if (ids.length) {
    const { data } = await supabase
      .from("registrations")
      .select("id, paper_title, theme, keywords, category, abstract_file")
      .in("id", ids);
    papers = data || [];
  }
  const paperById = new Map(papers.map((p) => [p.id, p]));

  res.json({
    reviewer: publicReviewer(req.reviewer),
    recommendations: REVIEW_RECOMMENDATIONS,
    assignments: (assignments || []).map((a) => {
      const paper = paperById.get(a.registration_id) || {};
      return {
        id: a.id,
        status: a.status,
        recommendation: a.recommendation,
        comments_to_author: a.comments_to_author,
        comments_to_organizer: a.comments_to_organizer,
        assigned_at: a.assigned_at,
        submitted_at: a.submitted_at,
        paper: {
          reference: paper.id || a.registration_id,
          title: paper.paper_title || "(no title)",
          theme: paper.theme || "",
          keywords: paper.keywords || "",
          has_file: !!paper.abstract_file
        }
      };
    })
  });
});

async function getOwnAssignment(req, res) {
  const { data: assignment } = await supabase
    .from("review_assignments")
    .select("*")
    .eq("id", req.params.id)
    .eq("reviewer_id", req.reviewer.id)
    .maybeSingle();

  if (!assignment) {
    res.status(404).json({ error: "This abstract is not assigned to you." });
    return null;
  }
  return assignment;
}

app.get("/api/reviewer/assignments/:id/abstract", requireReviewer, async (req, res) => {
  const assignment = await getOwnAssignment(req, res);
  if (!assignment) return;

  const { data: registration } = await supabase
    .from("registrations")
    .select("abstract_file")
    .eq("id", assignment.registration_id)
    .maybeSingle();

  if (!registration?.abstract_file) {
    return res.status(404).json({ error: "No abstract file was uploaded for this submission." });
  }

  const { data, error } = await supabase.storage
    .from(ABSTRACT_BUCKET)
    .createSignedUrl(registration.abstract_file, 60 * 10);

  if (error) {
    return res.status(500).json({ error: error.message });
  }

  res.json({ url: data.signedUrl });
});

app.post("/api/reviewer/assignments/:id/review", requireReviewer, async (req, res) => {
  const assignment = await getOwnAssignment(req, res);
  if (!assignment) return;

  const recommendation = String(req.body?.recommendation || "");
  const commentsToAuthor = String(req.body?.commentsToAuthor || "").trim().slice(0, 10000);
  const commentsToOrganizer = String(req.body?.commentsToOrganizer || "").trim().slice(0, 5000);

  if (!REVIEW_RECOMMENDATIONS.includes(recommendation)) {
    return res.status(400).json({ error: "Please choose a recommendation." });
  }
  if (!commentsToAuthor) {
    return res.status(400).json({ error: "Please write your comments and suggestions for the author." });
  }

  const { error } = await supabase
    .from("review_assignments")
    .update({
      status: "Submitted",
      recommendation,
      comments_to_author: commentsToAuthor,
      comments_to_organizer: commentsToOrganizer,
      submitted_at: new Date().toISOString()
    })
    .eq("id", assignment.id);

  if (error) {
    return res.status(500).json({ error: error.message });
  }

  await notifyAdmins(
    `Review submitted for ${assignment.registration_id}`,
    `<div style="font-family: Arial, sans-serif;"><p><strong>${escapeHtml(req.reviewer.name)}</strong> submitted a review for <strong>${escapeHtml(assignment.registration_id)}</strong>.</p>
      <p>Recommendation: <strong>${escapeHtml(recommendation)}</strong></p>
      <p>Open the admin dashboard to read it and send the suggestions to the author.</p></div>`
  );

  res.json({ ok: true });
});

// --- Admin side of reviewing ---

app.get("/api/admin/reviewers", requireAdmin, SUBMISSIONS, async (req, res) => {
  const [{ data: reviewers, error }, { data: assignments, error: assignmentError }] = await Promise.all([
    supabase.from("reviewers").select("*").order("created_at", { ascending: false }),
    supabase.from("review_assignments").select("*").order("assigned_at", { ascending: true })
  ]);

  if (error || assignmentError) {
    const err = error || assignmentError;
    return res.json({ ok: false, setupNeeded: reviewTableMissing(err), error: err.message, reviewers: [], assignments: [] });
  }

  res.json({ ok: true, reviewers: (reviewers || []).map(publicReviewer), assignments: assignments || [] });
});

app.post("/api/admin/reviewers/:id/active", requireAdmin, SUBMISSIONS, async (req, res) => {
  const { error } = await supabase
    .from("reviewers")
    .update({ active: !!req.body?.active })
    .eq("id", req.params.id);

  if (error) {
    return res.status(500).json({ error: error.message });
  }
  res.json({ ok: true });
});

app.post("/api/admin/registrations/:id/assign-reviewer", requireAdmin, SUBMISSIONS, async (req, res) => {
  const reviewerId = req.body?.reviewerId;

  const [{ data: registration }, { data: reviewer }] = await Promise.all([
    supabase.from("registrations").select("id, paper_title").eq("id", req.params.id).maybeSingle(),
    supabase.from("reviewers").select("*").eq("id", reviewerId).maybeSingle()
  ]);

  if (!registration) {
    return res.status(404).json({ error: "Registration not found." });
  }
  if (!reviewer || reviewer.active === false) {
    return res.status(400).json({ error: "Please choose an active reviewer." });
  }

  const { error } = await supabase
    .from("review_assignments")
    .insert({ registration_id: registration.id, reviewer_id: reviewer.id, status: "Assigned" });

  if (error) {
    if (error.code === "23505") {
      return res.status(409).json({ error: "This abstract is already assigned to that reviewer." });
    }
    return res.status(500).json({ error: error.message });
  }

  const reviewerLink = `${getSiteUrl(req)}/reviewer`;
  const subject = `New abstract to review: ${registration.id}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px; color: #0f172a;">
      <h1 style="color: #0e7490; margin: 0 0 16px 0;">Abstract review request</h1>
      <p>Dear <strong>${escapeHtml(reviewer.name)}</strong>,</p>
      <p>You have been assigned a new abstract to review for <strong>Particles Without Borders 2027</strong>:</p>
      <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 20px; margin: 24px 0;">
        <p style="margin: 0 0 8px 0;"><strong>Reference:</strong> ${escapeHtml(registration.id)}</p>
        <p style="margin: 0;"><strong>Title:</strong> ${escapeHtml(registration.paper_title || "—")}</p>
      </div>
      <p><a href="${escapeHtml(reviewerLink)}" style="display: inline-block; background: #0e7490; color: #ffffff; padding: 12px 18px; border-radius: 999px; text-decoration: none; font-weight: 700;">Open reviewer dashboard</a></p>
      <p>Thank you for your support.</p>
    </div>`;

  let emailSent = true;
  try {
    await sendEmail({ to: reviewer.email, subject, html });
  } catch (err) {
    emailSent = false;
    console.error("Reviewer assignment email failed:", err);
  }
  await logEmail({ registrationId: registration.id, to: reviewer.email, subject, status: emailSent ? "sent" : "failed" });

  res.json({ ok: true, emailSent });
});

app.post("/api/admin/assignments/:id/remove", requireAdmin, SUBMISSIONS, async (req, res) => {
  const { error } = await supabase.from("review_assignments").delete().eq("id", req.params.id);
  if (error) {
    return res.status(500).json({ error: error.message });
  }
  res.json({ ok: true });
});

app.post("/api/admin/registrations/:id/send-reviews", requireAdmin, SUBMISSIONS, async (req, res) => {
  const { data: registration } = await supabase
    .from("registrations")
    .select("*")
    .eq("id", req.params.id)
    .maybeSingle();

  if (!registration) {
    return res.status(404).json({ error: "Registration not found." });
  }

  const { data: reviews, error } = await supabase
    .from("review_assignments")
    .select("*")
    .eq("registration_id", registration.id)
    .eq("status", "Submitted")
    .order("submitted_at", { ascending: true });

  if (error) {
    return res.status(500).json({ error: error.message });
  }
  if (!reviews?.length) {
    return res.status(400).json({ error: "There are no submitted reviews for this abstract yet." });
  }

  const note = String(req.body?.note || "").trim();
  const reviewBlocks = reviews.map((review, index) => `
    <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 20px; margin: 16px 0;">
      <p style="margin: 0 0 8px 0;"><strong>Reviewer ${index + 1}</strong></p>
      <p style="margin: 0 0 8px 0;"><strong>Recommendation:</strong> ${escapeHtml(review.recommendation || "—")}</p>
      <p style="margin: 0; white-space: pre-wrap;">${escapeHtml(review.comments_to_author || "")}</p>
    </div>`).join("");

  const subject = `Reviewer comments for ${registration.id} - Particles Without Borders 2027`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px; color: #0f172a;">
      <h1 style="color: #0e7490; margin: 0 0 16px 0;">Reviewer comments</h1>
      <p>Dear <strong>${escapeHtml(registration.name)}</strong>,</p>
      <p>Your abstract <strong>"${escapeHtml(registration.paper_title || "")}"</strong> (${escapeHtml(registration.id)}) has been reviewed. The reviewers' comments and suggestions are below.</p>
      ${note ? `<p style="white-space: pre-wrap;">${escapeHtml(note)}</p>` : ""}
      ${reviewBlocks}
      <p>Questions? Email us at <a href="mailto:secretariat@particleswithoutborders.com">secretariat@particleswithoutborders.com</a></p>
    </div>`;

  try {
    await sendEmail({ to: registration.email, subject, html });
    await logEmail({ registrationId: registration.id, to: registration.email, subject, status: "sent" });
  } catch (err) {
    await logEmail({ registrationId: registration.id, to: registration.email, subject, status: "failed" });
    return res.status(500).json({ error: err.message || "Email failed" });
  }

  await supabase
    .from("review_assignments")
    .update({ sent_to_author_at: new Date().toISOString() })
    .in("id", reviews.map((r) => r.id));

  res.json({ ok: true, emailContent: { subject, html } });
});

app.post("/api/visits", async (req, res) => {
  try {
    const path = String(req.body?.path || "/").slice(0, 100);
    const visitorId = String(req.body?.visitorId || "").slice(0, 80);
    const referrer = String(req.body?.referrer || "").slice(0, 300);

    const forwarded = req.headers["x-forwarded-for"];
    const ip = (typeof forwarded === "string" ? forwarded.split(",")[0].trim() : req.socket?.remoteAddress) || "Unknown";
    const country = req.headers["x-vercel-ip-country"] || "Unknown";
    const city = req.headers["x-vercel-ip-city"] ? decodeURIComponent(req.headers["x-vercel-ip-city"]) : "Unknown";
    const userAgent = req.headers["user-agent"] || "";
    const { device, browser, os } = parseUserAgent(userAgent);
    const createdAt = new Date().toISOString();

    const visitRecord = {
      visitor_id: visitorId,
      path,
      referrer,
      ip,
      country,
      city,
      user_agent: userAgent.slice(0, 250),
      device,
      browser,
      os,
      created_at: createdAt
    };

    let totalVisits = 0;
    inMemoryVisitCount += 1;
    fallbackVisits.unshift(visitRecord);
    if (fallbackVisits.length > 300) fallbackVisits.pop();

    try {
      const { error: insertError } = await supabase.from("site_visits").insert(visitRecord);
      if (!insertError) {
        const { count } = await supabase
          .from("site_visits")
          .select("*", { count: "exact", head: true });
        totalVisits = count || inMemoryVisitCount;
      } else {
        totalVisits = inMemoryVisitCount;
      }
    } catch {
      totalVisits = inMemoryVisitCount;
    }

    res.json({ ok: true, totalVisits });
  } catch (err) {
    res.json({ ok: false, error: err.message, totalVisits: inMemoryVisitCount });
  }
});

app.get("/api/visits/count", async (req, res) => {
  try {
    const { count, error } = await supabase
      .from("site_visits")
      .select("*", { count: "exact", head: true });

    if (!error && typeof count === "number") {
      return res.json({ totalVisits: count });
    }
  } catch {}
  res.json({ totalVisits: inMemoryVisitCount || 1 });
});

app.get("/api/admin/visits", requireAdmin, SUBMISSIONS, async (req, res) => {
  let visits = [];
  let tableExists = true;
  let totalCount = 0;

  try {
    const { data, error } = await supabase
      .from("site_visits")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      tableExists = false;
      visits = fallbackVisits;
    } else {
      visits = data || [];
      const { count } = await supabase
        .from("site_visits")
        .select("*", { count: "exact", head: true });
      totalCount = count || visits.length;
    }
  } catch {
    tableExists = false;
    visits = fallbackVisits;
  }

  const finalTotal = tableExists ? (totalCount || visits.length) : inMemoryVisitCount;
  const uniqueVisitorSet = new Set(visits.map((v) => v.visitor_id || v.ip).filter(Boolean));
  const uniqueVisitors = uniqueVisitorSet.size;

  const todayStr = new Date().toISOString().slice(0, 10);
  const visitsToday = visits.filter((v) => v.created_at && v.created_at.startsWith(todayStr)).length;

  const countryCounts = {};
  for (const v of visits) {
    const c = v.country || "Unknown";
    countryCounts[c] = (countryCounts[c] || 0) + 1;
  }
  const topCountries = Object.entries(countryCounts)
    .map(([country, count]) => ({ country, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const pageCounts = {};
  for (const v of visits) {
    const p = v.path || "/";
    pageCounts[p] = (pageCounts[p] || 0) + 1;
  }
  const topPages = Object.entries(pageCounts)
    .map(([path, count]) => ({ path, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  res.json({
    ok: true,
    tableExists,
    totalVisits: finalTotal,
    uniqueVisitors,
    visitsToday,
    topCountries,
    topPages,
    recentVisits: visits.slice(0, 100)
  });
});

app.get("/", (req, res) => res.json({ status: "ok" }));
app.get("/api/health", (req, res) => res.json({ status: "ok" }));

const PORT = process.env.PORT || 5000;

if (process.env.NODE_ENV !== "production") {
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}

export default app;
