import { NextRequest, NextResponse } from "next/server";
import {
  appointmentService,
  normalizePhone,
  patientService,
  registrationSequenceService,
  websiteEnquiryService,
} from "@spiritualhomeo/database";
import { sendFcmNotification } from "@/lib/fcm";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const branch = searchParams.get("branch") || undefined;
    const status = (searchParams.get("status") || "ALL").toUpperCase();
    const period = (searchParams.get("period") || "all") as "this_month" | "last_month" | "all";
    const search = searchParams.get("search") || "";

    const [allForPeriod, enquiries] = await Promise.all([
      websiteEnquiryService.getAll({ branch, status: "ALL", period, search }),
      websiteEnquiryService.getAll({ branch, status, period, search }),
    ]);

    const counts = {
      all: allForPeriod.length,
      enquiry: allForPeriod.filter((e) => e.status === "ENQUIRY").length,
      booked: allForPeriod.filter((e) => e.status === "BOOKED").length,
    };

    return NextResponse.json({
      success: true,
      enquiries,
      counts,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to fetch website enquiries" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const enquiryId = String(body?.enquiryId || "").trim();
    if (!enquiryId) {
      return NextResponse.json({ success: false, error: "enquiryId is required" }, { status: 400 });
    }

    const enquiry = await websiteEnquiryService.getById(enquiryId);
    if (!enquiry) {
      return NextResponse.json({ success: false, error: "Website enquiry not found" }, { status: 404 });
    }
    if (enquiry.status === "BOOKED") {
      return NextResponse.json(
        { success: false, error: "This enquiry has already been booked." },
        { status: 400 }
      );
    }

    const patientName = String(body?.patientName || enquiry.patientName || "").trim();
    const phoneNumber = String(body?.phoneNumber || body?.phone || enquiry.phone || "").trim();
    const branch = String(body?.branch || enquiry.branch || "KPHB Branch").trim();
    const appointmentDate = String(body?.appointmentDate || enquiry.appointmentDate || "").trim();
    const selectedTimeSlot = String(body?.selectedTimeSlot || body?.timeSlot || enquiry.timeSlot || "10:00 AM").trim();
    const selectedDoctor = String(body?.selectedDoctor || body?.doctorId || enquiry.doctorId || "doc-1").trim();
    const doctorName = String(body?.doctorName || enquiry.doctorName || "Consultant Doctor").trim();
    const consultationMode = String(body?.consultationMode || enquiry.consultationMode || "In-Clinic").trim();
    const diseases = String(body?.diseases || enquiry.diseases || "").trim();
    const notes = String(body?.notes || enquiry.notes || "").trim();
    const source = String(body?.marketingSource || body?.source || enquiry.source || "Website").trim() || "Website";
    const registrationIdInput = String(body?.registrationId || "").trim();
    const bookedBy = String(body?.bookedBy || body?.bookedByName || "Reception").trim();
    const bookedByRole = String(body?.bookedByRole || "RECEPTION").trim();

    if (!patientName || !phoneNumber || !appointmentDate || !selectedTimeSlot) {
      return NextResponse.json(
        { success: false, error: "Missing required fields (patientName, phoneNumber, appointmentDate, timeSlot)." },
        { status: 400 }
      );
    }

    const cleanPhone = normalizePhone(phoneNumber);
    let matchedPatient: any = null;
    if (registrationIdInput && registrationIdInput !== "SPH-GEN") {
      matchedPatient = await patientService.getByRegId(registrationIdInput.toUpperCase());
    }
    if (!matchedPatient && cleanPhone.length >= 10) {
      const phoneProfiles = await patientService.getProfilesByPhone(cleanPhone);
      const normName = patientName.toLowerCase();
      matchedPatient = phoneProfiles.find((p) => p.name.trim().toLowerCase() === normName);
    }

    const finalRegId = matchedPatient?.regId
      ? matchedPatient.regId
      : registrationIdInput && registrationIdInput !== "SPH-GEN"
        ? registrationIdInput.toUpperCase()
        : await registrationSequenceService.getNextRegistrationId(branch || "KPB");

    const finalIsReback = Boolean(matchedPatient);
    let resolvedMarketingSource = source;
    if (finalIsReback) {
      const srcInfo = patientService.resolveNextAppointmentSourceForProfile(finalRegId, matchedPatient);
      resolvedMarketingSource = srcInfo.preserveOriginalSource
        ? srcInfo.nextAppointmentSource
        : source || "Old Patient";
    }

    const savedAppointment = await appointmentService.createAppointment({
      registrationId: finalRegId,
      patientName: matchedPatient?.name || patientName,
      phone: phoneNumber,
      diseases,
      marketingSource: resolvedMarketingSource,
      consultationMode,
      doctorId: selectedDoctor,
      doctorName,
      appointmentDate,
      timeSlot: selectedTimeSlot,
      branch,
      isReback: finalIsReback,
      notes,
      bookedByName: bookedBy,
      bookedByRole,
      websiteEnquiryId: enquiry.id,
    } as any);

    const updatedEnquiry = await websiteEnquiryService.markBooked(enquiry.id, {
      bookedAppointmentId: savedAppointment.id,
      bookedRegistrationId: finalRegId,
      bookedBy,
      bookedByRole,
      source: resolvedMarketingSource,
    });

    await Promise.allSettled([
      sendFcmNotification({
        title: "Website Enquiry Booked ✓",
        body: `${savedAppointment.patientName} (${finalRegId}) converted to appointment by ${bookedBy} • ${branch} on ${appointmentDate} at ${selectedTimeSlot}.`,
        roles: ["ADMIN", "HR"],
        includeAllBranchesForRoles: ["ADMIN", "HR"],
        data: {
          type: "WEBSITE_ENQUIRY_BOOKED",
          enquiryId: enquiry.id,
          appointmentId: savedAppointment.id,
          branch,
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      appointment: savedAppointment,
      enquiry: updatedEnquiry,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to book website enquiry" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const id = String(body?.id || "").trim();
    const status = String(body?.status || "").toUpperCase() as "ENQUIRY" | "BOOKED" | "CANCELLED";
    if (!id || !["ENQUIRY", "BOOKED", "CANCELLED"].includes(status)) {
      return NextResponse.json({ success: false, error: "Valid id and status are required" }, { status: 400 });
    }
    const updated = await websiteEnquiryService.updateStatus(id, status);
    if (!updated) {
      return NextResponse.json({ success: false, error: "Website enquiry not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, enquiry: updated });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to update website enquiry" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    let id = String(searchParams.get("id") || "").trim();
    if (!id) {
      const body = await req.json().catch(() => null);
      id = String(body?.id || "").trim();
    }
    if (!id) {
      return NextResponse.json({ success: false, error: "id is required" }, { status: 400 });
    }
    const deleted = await websiteEnquiryService.delete(id);
    if (!deleted) {
      return NextResponse.json({ success: false, error: "Website enquiry not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to delete website enquiry" },
      { status: 500 }
    );
  }
}
