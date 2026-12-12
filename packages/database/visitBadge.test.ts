import assert from "node:assert/strict";
import { computePatientVisitBadge, decorateAppointmentWithVisitInfo } from "./index.ts";

// 1. New patient, 1st visit completed same day, no follow-up -> stays "New"
{
  const pat = {
    id: "pat_1",
    regId: "SPH-CHN-5561",
    name: "test",
    phone: "5123517980",
    completedVisitsCount: 1,
    branch: "Chandanagar Branch",
  } as any;

  const firstAppt = {
    id: "apt_1",
    registrationId: "SPH-CHN-5561",
    patientName: "test",
    phone: "5123517980",
    appointmentDate: "11-12-2026",
    status: "COMPLETED",
    isFeeCollected: true,
    consultationFee: 2,
    medicineFee: 0,
    totalPaid: 2,
  } as any;

  const res1 = decorateAppointmentWithVisitInfo(firstAppt, [firstAppt], [pat], []);
  assert.equal(res1.visitBadge, "New", "1st visit completed same day should stay New");
  assert.equal(res1.firstConsultOnlyCompleted, false, "1st visit itself should not show 1st Consult");

  // Next day (2nd visit), no follow-up -> "Revisit" + "1st Consult"
  const secondAppt = {
    id: "apt_2",
    registrationId: "SPH-CHN-5561",
    patientName: "test",
    phone: "5123517980",
    appointmentDate: "12-12-2026",
    status: "WAITING",
  } as any;

  const res2 = decorateAppointmentWithVisitInfo(secondAppt, [firstAppt, secondAppt], [pat], []);
  assert.equal(res2.visitBadge, "Revisit", "2nd visit with no follow-up should be Revisit");
  assert.equal(res2.firstConsultOnlyCompleted, true, "2nd visit after 1st Consult Only should show 1st Consult");
}

// 2. New patient with follow-up opted: today stays "New", tomorrow -> "In-Dur", after expiry -> "Revisit"
{
  const pat = {
    id: "pat_2",
    regId: "SPH-CHN-5562",
    name: "FollowUp Patient",
    phone: "9999988888",
    completedVisitsCount: 1,
  } as any;

  const visit1 = {
    id: "apt_f1",
    registrationId: "SPH-CHN-5562",
    patientName: "FollowUp Patient",
    phone: "9999988888",
    appointmentDate: "2026-12-11",
    followUpDate: "2026-12-25",
    followUpStartDate: "2026-12-11",
    status: "COMPLETED",
    isFeeCollected: true,
    consultationFee: 500,
    medicineFee: 1000,
    totalPaid: 1500,
  } as any;

  const resToday = decorateAppointmentWithVisitInfo(visit1, [visit1], [pat], []);
  assert.equal(resToday.visitBadge, "New", "Consultation day with follow-up opted must remain New");

  const visit2InDur = {
    id: "apt_f2",
    registrationId: "SPH-CHN-5562",
    patientName: "FollowUp Patient",
    phone: "9999988888",
    appointmentDate: "2026-12-12",
    status: "WAITING",
  } as any;
  const resTomorrow = decorateAppointmentWithVisitInfo(visit2InDur, [visit1, visit2InDur], [pat], []);
  assert.equal(resTomorrow.visitBadge, "In-Dur", "Next day within follow-up window must be In-Dur");

  const visit3Expired = {
    id: "apt_f3",
    registrationId: "SPH-CHN-5562",
    patientName: "FollowUp Patient",
    phone: "9999988888",
    appointmentDate: "2026-12-26",
    status: "WAITING",
  } as any;
  const resExpired = decorateAppointmentWithVisitInfo(visit3Expired, [visit1, visit3Expired], [pat], []);
  assert.equal(resExpired.visitBadge, "Revisit", "After follow-up expires must become Revisit");
}

// 3. Revisit patient with follow-up opted: today -> "Revisit", tomorrow -> "In-Dur"
{
  const sameDay = computePatientVisitBadge(2, "2026-12-25", {
    followUpStartDate: "2026-12-11",
    referenceDate: "2026-12-11",
    hasPriorVisits: true,
  });
  assert.equal(sameDay.badge, "Revisit", "Revisit patient on consultation day stays Revisit");

  const nextDay = computePatientVisitBadge(2, "2026-12-25", {
    followUpStartDate: "2026-12-11",
    referenceDate: "2026-12-12",
    hasPriorVisits: true,
  });
  assert.equal(nextDay.badge, "In-Dur", "Revisit patient from tomorrow becomes In-Dur");
}

// 4. Package member: start day -> "New"/"Revisit", next day -> "In-Dur", after end -> "Revisit"
{
  const startDayNew = computePatientVisitBadge(0, null, {
    hasActivePackage: true,
    packageStartDate: "2026-12-11",
    packageEndDate: "2027-03-11",
    referenceDate: "2026-12-11",
    hasPriorVisits: false,
  });
  assert.equal(startDayNew.badge, "New", "Package start day for new patient stays New");

  const nextDayPkg = computePatientVisitBadge(1, null, {
    hasActivePackage: true,
    packageStartDate: "2026-12-11",
    packageEndDate: "2027-03-11",
    referenceDate: "2026-12-12",
    hasPriorVisits: true,
  });
  assert.equal(nextDayPkg.badge, "In-Dur", "Package member from tomorrow becomes In-Dur");

  const afterPkgEnd = computePatientVisitBadge(1, null, {
    hasActivePackage: true,
    packageStartDate: "2026-12-11",
    packageEndDate: "2027-03-11",
    referenceDate: "2027-03-12",
    hasPriorVisits: true,
  });
  assert.equal(afterPkgEnd.badge, "Revisit", "After package end date becomes Revisit");
}

console.log("ALL VISIT BADGE & ICON TESTS PASSED!");
