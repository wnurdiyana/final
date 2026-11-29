import express from "express";
import cors from "cors";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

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

function generateRegistrationId() {
  return `PWB-${new Date().getFullYear()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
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
      <p style="color: #94a3b8; font-size: 12px;">Particles Without Borders - KLCC, Kuala Lumpur - 27 & 28 September 2027</p>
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

function validateAdminToken(token) {
  if (process.env.ADMIN_USERS) {
    const decoded = Buffer.from(token || "", "base64").toString("utf8");
    const separator = decoded.indexOf(":");

    if (separator === -1) {
      return false;
    }

    const adminId = decoded.slice(0, separator);
    const password = decoded.slice(separator + 1);
    return process.env.ADMIN_USERS
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .some((entry) => {
        const entrySeparator = entry.indexOf(":");
        return entrySeparator !== -1 &&
          entry.slice(0, entrySeparator) === adminId &&
          entry.slice(entrySeparator + 1) === password;
      });
  }

  return !!process.env.ADMIN_PASSWORD && token === process.env.ADMIN_PASSWORD;
}

function requireAdmin(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");

  if (!process.env.ADMIN_USERS && !process.env.ADMIN_PASSWORD) {
    return res.status(500).json({ error: "ADMIN_USERS is not configured in Vercel environment variables." });
  }

  if (!token || !validateAdminToken(token)) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  next();
}

function getInvoiceAmount(category = "") {
  const lower = category.toLowerCase();

  if (lower.includes("industry")) {
    return lower.includes("listener") ? 320 : 400;
  }

  if (lower.includes("academician")) {
    return lower.includes("listener") ? 160 : 200;
  }

  if (lower.includes("student")) {
    return 100;
  }

  return 0;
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
      <p style="color: #94a3b8; font-size: 12px;">Particles Without Borders - KLCC, Kuala Lumpur - 27 & 28 September 2027</p>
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

  const id = generateRegistrationId();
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

    const abstractPath = await uploadAbstractFile(id, abstractFile);

    const { error: dbError } = await supabase
      .from("registrations")
      .insert({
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
      });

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

app.get("/api/admin/registrations/:id/abstract", requireAdmin, async (req, res) => {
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

app.post("/api/admin/registrations/:id/invoice", requireAdmin, async (req, res) => {
  const registrationId = req.params.id;

  const { data: registration, error: fetchError } = await supabase
    .from("registrations")
    .select("*")
    .eq("id", registrationId)
    .single();

  if (fetchError || !registration) {
    return res.status(404).json({ error: fetchError?.message || "Registration not found" });
  }

  const invoice = {
    id: `INV-${new Date().getFullYear()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
    registration_id: registration.id,
    amount: getInvoiceAmount(registration.category),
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
        payment_status: "Invoice Sent"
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

app.post("/api/admin/registrations/:id/decision", requireAdmin, async (req, res) => {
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
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px; color: #0f172a;">
      <h1 style="color: #0e7490; margin: 0 0 16px 0;">Submission ${escapeHtml(decision)}</h1>
      <p>Dear <strong>${escapeHtml(registration.name)}</strong>,</p>
      <p>Your submission for <strong>Particles Without Borders 2027</strong> has been marked as <strong>${escapeHtml(decision)}</strong>.</p>
      <p><strong>Registration ID:</strong> ${escapeHtml(registration.id)}</p>
      <p>Questions? Email us at <a href="mailto:secretariat@particleswithoutborders.com">secretariat@particleswithoutborders.com</a></p>
    </div>
  `;

  try {
    await sendEmail({ to: registration.email, subject, html });
    await supabase
      .from("registrations")
      .update({ review_status: decision, decision_sent: true })
      .eq("id", registration.id);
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

app.get("/api/admin/visits", requireAdmin, async (req, res) => {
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
