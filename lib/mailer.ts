import { Resend } from "resend";
import { appConfig } from "@/lib/env";
import { buildCustomerMail, buildInternalMail } from "@/lib/mail";
import type { InspectionRecord } from "@/lib/domain";

interface MailAttachment {
  filename: string;
  content: Buffer;
}

function createResendClient() {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return null;
  }

  return new Resend(apiKey);
}

export async function sendInspectionEmails(
  inspection: InspectionRecord,
  customerEmail: string,
  customerName: string,
  companyName: string,
  files?: {
    pdf?: MailAttachment;
    word?: MailAttachment;
    photos?: MailAttachment[];
  },
  options?: {
    sendPdfToCustomer?: boolean;
    sendInternalMail?: boolean;
  }
) {
  const resend = createResendClient();
  if (!resend) {
    return {
      internal: "skipped" as const,
      customer: (options?.sendPdfToCustomer ?? inspection.sendPdfToCustomer)
        ? ("skipped" as const)
        : ("not_requested" as const)
    };
  }

  const internalMail = buildInternalMail(companyName, inspection.inspectionNumber);
  const photos=files?.photos||[];
  const attachments = [...(files?.word ? [files.word] : []),...photos];
  const sendInternalMail = options?.sendInternalMail ?? true;
  let internalStatus: "sent" | "skipped" | "failed" = "skipped";

  if (sendInternalMail) {
    try {
      const result=await resend.emails.send({
        from: appConfig.mailFrom,
        replyTo: appConfig.mailReplyTo,
        to: [appConfig.mailInternalTo],
        subject: internalMail.subject,
        text: internalMail.text,
        attachments
      });
      if(result.error)throw new Error(result.error.message);
      console.info("Internal inspection mail sent", {
        inspectionNumber: inspection.inspectionNumber,
        recipient: appConfig.mailInternalTo
      });
      internalStatus = "sent";
    } catch (error) {
      console.error("Internal inspection mail failed", {
        inspectionNumber: inspection.inspectionNumber,
        recipient: appConfig.mailInternalTo,
        error
      });

      return {
        internal: "failed" as const,
        customer: (options?.sendPdfToCustomer ?? inspection.sendPdfToCustomer)
          ? ("skipped" as const)
          : ("not_requested" as const)
      };
    }
  }

  let customerStatus: "sent" | "skipped" | "not_requested" | "failed" = "not_requested";

  if ((options?.sendPdfToCustomer ?? inspection.sendPdfToCustomer) && customerEmail && files?.pdf) {
    const customerMail = buildCustomerMail(customerName);
    try {
      const result=await resend.emails.send({
        from: appConfig.mailFrom,
        replyTo: appConfig.mailReplyTo,
        to: [customerEmail],
        subject: customerMail.subject,
        html: customerMail.html,
        attachments: [files.pdf,...photos]
      });
      if(result.error)throw new Error(result.error.message);
      console.info("Customer inspection mail sent", {
        inspectionNumber: inspection.inspectionNumber,
        recipient: customerEmail
      });
      customerStatus = "sent";
    } catch (error) {
      console.error("Customer inspection mail failed", {
        inspectionNumber: inspection.inspectionNumber,
        recipient: customerEmail,
        error
      });
      customerStatus = "failed";
    }
  }

  return {
    internal: internalStatus,
    customer: customerStatus
  };
}
