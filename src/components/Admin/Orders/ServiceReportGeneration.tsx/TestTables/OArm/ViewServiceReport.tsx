// src/components/reports/ViewServiceReportOArm.tsx
import { normalizePlusMinusSign } from "../shared/mainTestTableDisplay";
import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getReportHeaderForOArm, saveReportHeader, getDetails, getTools, getAssignedToolsForEngineerByMachine , saveReportPdfForOArm } from "../../../../../../api";
import { generatePDF, estimateReportPages } from "../../../../../../utils/generatePDF";
import MainTestTableForOArm from "./MainTestTableForOArm";
import { ReportPdfPageHeader } from "../RadiographyFixed/component/Header";
import { ReportPdfPageFooter } from "../RadiographyFixed/component/Footer";
import { ReportPdfPageFooterEnd } from "../RadiographyFixed/component/FooterEnd";
import { ReportPdfPageNoteQR } from "../RadiographyFixed/component/NoteQR";
import { ReportPdfPageDeclaration } from "../RadiographyFixed/component/Declaration";
import { evaluateTotalFiltrationPassFail } from "../totalFiltrationPassFail";
import { EmbeddedViewReportPdfProps, getEmbeddedReportContentId, saveGeneratedReportPdfToDb, useEmbeddedReportPdfAutoSave } from "../shared/embeddedViewReportPdf";

interface Tool {
  slNumber: string;
  nomenclature: string;
  make: string;
  model: string;
  SrNo: string;
  range: string;
  calibrationCertificateNo: string;
  calibrationValidTill: string;
}

interface Note {
  slNo: string;
  text: string;
}

interface ReportData {
  customerName: string;
  address: string;
  city?: string;
  hospitalName?: string;
  fullAddress?: string;
  leadOwner?: any;
  manufacturerName?: string;
  leadOwnerType?: string;
  leadOwnerRole?: string;
  leadOwnerName?: string;
  srfNumber: string;
  srfDate: string;
  reportULRNumber?: string;
  testReportNumber: string;
  issueDate: string;
  nomenclature: string;
  make: string;
  model: string;
  slNumber: string;
  condition: string;
  testingProcedureNumber: string;
  engineerNameRPId: string;
  rpId?: string;
  testDate: string;
  testDueDate: string;
  location: string;
  temperature: string;
  humidity: string;
  hasTimer?: boolean | null;
  toolsUsed?: Tool[];
  qrCode?: string;
  engineerId?: string;
  reportStatus?: string;
  notes?: Note[];
  pages?: string;
  authorizedSignatoryName?: string;
  authorizedSignatorySignature?: string;

  // Test documents
  ExposureRateTableTopOArm?: any;
  HighContrastResolutionOArm?: any;
  LowContrastResolutionOArm?: any;
  OutputConsistencyForOArm?: any;
  TotalFilterationForOArm?: any;
  TubeHousingLeakageOArm?: any;
  LinearityOfMasLoadingStationOArm?: any;
}

const defaultNotes: Note[] = [
  { slNo: "5.1", text: "The Test Report relates only to the above item only." },
  { slNo: "5.2", text: "Publication or reproduction of this Certificate in any form other than by complete set of the whole report & in the language written, is not permitted without the written consent of ABPL." },
  { slNo: "5.3", text: "Corrections/erasing invalidates the Test Report." },
  { slNo: "5.4", text: "Referred standard for Testing: AERB Test Protocol 2016 - AERB/RF-MED/SC-3 (Rev. 2) Quality Assurance Formats." },
  { slNo: "5.5", text: "Any error in this Report should be brought to our knowledge within 30 days from the date of this report." },
  { slNo: "5.6", text: "Results reported are valid at the time of and under the stated conditions of measurements." },
  { slNo: "5.7", text: "Name, Address & Contact detail is provided by Customer." },
];

interface ViewServiceReportOArmProps extends EmbeddedViewReportPdfProps {}

const ViewServiceReportOArm: React.FC<ViewServiceReportOArmProps> = ({
  serviceIdProp,
  embedded = false,
  refreshKey = 0,
  onReportLoaded,
  autoSavePdfToken = 0,
  onPdfSaveComplete,
  saveReportPdf = saveReportPdfForOArm,
  pdfFilenamePrefix = "OArm",
}) => {
  const [searchParams] = useSearchParams();
  const serviceId = serviceIdProp || searchParams.get("serviceId");
  const reportContentId = getEmbeddedReportContentId(embedded);

  const [loading, setLoading] = useState(true);
  const [report, setReport] = useState<ReportData | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [testData, setTestData] = useState<any>({});

  useEffect(() => {
    const fetchReport = async () => {
      if (!serviceId) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      try {
        if (!embedded || !report) {
          setLoading(true);
        } else if (embedded) {
          setIsRefreshing(true);
        }
        const [response, detailsRes, toolsRes] = await Promise.all([
          getReportHeaderForOArm(serviceId),
          getDetails(serviceId).catch(() => null),
          getTools(serviceId).catch(() => null),
        ]);
        const toolMatchesMachine = (tool: any, machineType: string): boolean => {
          const machines = tool?.applicableMachines;
          if (!Array.isArray(machines) || machines.length === 0) return false;
          const mt = String(machineType || "").trim().toLowerCase();
          return machines.some((m: any) => String(m).trim().toLowerCase() === mt);
        };
        const normalizeTools = (raw: any): Tool[] => {
          if (!Array.isArray(raw)) return [];
          return raw.map((tool: any, index: number) => ({
            slNumber: String(tool?.slNumber || index + 1),
            nomenclature: tool?.nomenclature || "-",
            make: tool?.make || tool?.manufacturer || "-",
            model: tool?.model || "-",
            SrNo: tool?.SrNo || tool?.srNo || tool?.serialNumber || "-",
            range: tool?.range || "-",
            calibrationCertificateNo:
              tool?.calibrationCertificateNo || tool?.certificateNo || tool?.certificateNumber || "-",
            calibrationValidTill: tool?.calibrationValidTill || tool?.validTill || "",
          }));
        };
        const mergeTools = (primary: Tool[], secondary: Tool[]): Tool[] => {
          const seen = new Set<string>();
          const merged: Tool[] = [];
          const addUnique = (tool: Tool) => {
            const key = [
              String(tool.nomenclature || "").toLowerCase().trim(),
              String(tool.make || "").toLowerCase().trim(),
              String(tool.model || "").toLowerCase().trim(),
              String(tool.SrNo || "").toLowerCase().trim(),
              String(tool.calibrationCertificateNo || "").toLowerCase().trim(),
            ].join("|");
            if (!seen.has(key)) {
              seen.add(key);
              merged.push(tool);
            }
          };
          primary.forEach(addUnique);
          secondary.forEach(addUnique);
          return merged.map((tool, idx) => ({ ...tool, slNumber: String(idx + 1) }));
        };
        const reportData =
          response?.data?.data ||
          (response?.exists ? response?.data : null) ||
          (response?.success && response?.data ? response.data : null) ||
          (response?.data && typeof response.data === "object" ? response.data : null);

        if (reportData) {
          const data = reportData;
          const headerTools = normalizeTools(
            data.toolsUsed || data.tools || data.standards || data.toolsAssigned
          );
          const dd = detailsRes?.data?.data || detailsRes?.data || {};
          const machineType = String(dd?.machineType || data?.machineType || data?.nomenclature || "").trim();
          const engineerId =
            dd?.engineerAssigned?._id ||
            dd?.engineerAssigned?.id ||
            (typeof dd?.engineerAssigned === "string" ? dd.engineerAssigned : "");
          const machineToolsRes = engineerId
            ? await getAssignedToolsForEngineerByMachine(String(engineerId), machineType).catch(() => null)
            : null;
          const assignedTools = normalizeTools(
            (toolsRes?.data?.toolsAssigned || toolsRes?.data?.data?.toolsAssigned || [])
              .filter((t: any) => toolMatchesMachine(t, machineType))
          );
          const machineTools = normalizeTools(
            (machineToolsRes?.data?.toolsAssigned || machineToolsRes?.toolsAssigned || [])
              .filter((t: any) => toolMatchesMachine(t, machineType))
          );
          const liveTools = mergeTools(machineTools, assignedTools);
          const toolKeyOf = (t: Tool) =>
            [t.nomenclature, t.make, t.model, t.SrNo, t.calibrationCertificateNo]
              .map((s) => String(s || "").toLowerCase().trim())
              .join("|");
          const allowedKeys = new Set(liveTools.map(toolKeyOf));
          const filteredHeaderTools =
            allowedKeys.size > 0 ? headerTools.filter((t) => allowedKeys.has(toolKeyOf(t))) : headerTools;
          const mergedTools = mergeTools(filteredHeaderTools, liveTools);
          const detailsData = detailsRes?.data?.data || detailsRes?.data || {};
          const detailsFirstQaTest = Array.isArray(detailsData?.qaTests) ? detailsData.qaTests[0] : null;
          const qaTestDateStr = (() => {
            const src = detailsFirstQaTest?.qatestSubmittedAt || detailsFirstQaTest?.createdAt;
            if (!src) return "";
            try {
              return new Date(src).toISOString().split("T")[0];
            } catch {
              return "";
            }
          })();
          const srfKey = data?.srfNumber || detailsData?.srfNumber || "";
          const cachedOrderBySrfRaw = srfKey ? localStorage.getItem(`order-basic-by-srf-${srfKey}`) : null;
          const cachedOrderBySrf = cachedOrderBySrfRaw ? JSON.parse(cachedOrderBySrfRaw) : {};
          const detailsLeadOwner =
            detailsData?.leadOwner ||
            detailsData?.leadowner ||
            cachedOrderBySrf?.leadOwner ||
            null;
          const detailsLeadOwnerRole = String(
            detailsData?.leadOwnerType ||
            detailsData?.leadOwnerRole ||
            cachedOrderBySrf?.leadOwner?.role ||
            detailsLeadOwner?.role ||
            ""
          ).trim();
          const detailsLeadOwnerName = String(
            detailsData?.manufacturerName ||
            cachedOrderBySrf?.manufacturerName ||
            detailsLeadOwner?.name ||
            ""
          ).trim();

          setNotFound(false);

          setReport({
            customerName: data.customerName || "N/A",
            address: data.address || "N/A",
            city: data.city || detailsData?.city || "",
            hospitalName: data.hospitalName || detailsData?.hospitalName || cachedOrderBySrf?.hospitalName || "",
            fullAddress: data.fullAddress || detailsData?.fullAddress || cachedOrderBySrf?.fullAddress || "",
            leadOwner: data.leadOwner || data.leadowner || detailsLeadOwner || "",
            manufacturerName: data.manufacturerName || detailsData?.manufacturerName || cachedOrderBySrf?.manufacturerName || "",
            leadOwnerType: data.leadOwnerType || data.leadownerType || detailsLeadOwnerRole || "",
            leadOwnerRole: data.leadOwnerRole || data.leadownerRole || detailsLeadOwnerRole || "",
            leadOwnerName: data.leadOwnerName || detailsLeadOwnerName || "",
            srfNumber: data.srfNumber || "N/A",
            srfDate: data.srfDate || data.testDate || qaTestDateStr,
            reportULRNumber:
              data.reportULRNumber ||
              data.reportUlrNumber ||
              data.reportULRNo ||
              data.ulrNumber ||
              detailsFirstQaTest?.reportULRNumber ||
              detailsFirstQaTest?.reportUlrNumber ||
              detailsFirstQaTest?.reportULRNo ||
              detailsFirstQaTest?.ulrNumber ||
              "N/A",
            testReportNumber: data.testReportNumber || "N/A",
            issueDate: data.issueDate || "",
            nomenclature: data.nomenclature || "O-Arm",
            make: data.make || "N/A",
            model: data.model || "N/A",
            slNumber: data.slNumber || "N/A",
            condition: data.condition || "OK",
            testingProcedureNumber: data.testingProcedureNumber || "N/A",
            engineerNameRPId: data.engineerNameRPId || "N/A",
            rpId: data.rpId || "N/A",
            testDate: data.testDate || "",
            testDueDate: data.testDueDate || "",
            location: data.location || "N/A",
            temperature: data.temperature || "",
            humidity: data.humidity || "",
            hasTimer: typeof data.hasTimer === "boolean" ? data.hasTimer : null,
            toolsUsed: mergedTools,
            qrCode: data.qrCode || "",
            engineerId: String(detailsData?.engineerAssigned?._id || detailsData?.engineerAssigned?.id || ""),
            reportStatus: String(detailsFirstQaTest?.reportStatus || data.reportStatus || "pending"),

            notes: data.notes || defaultNotes,
            authorizedSignatoryName:
              (typeof data.authorizedSignatory === "object" && data.authorizedSignatory?.name) ||
              data.authorizedSignatoryName ||
              "",
            authorizedSignatorySignature:
              (typeof data.authorizedSignatory === "object" && data.authorizedSignatory?.signature) ||
              data.authorizedSignatorySignature ||
              "",
          });

          // Transform Tube Housing Leakage — support top-level + settings[] + alternate array/field names from API
          const tubeHousingData = data.TubeHousingLeakageOArm;
          let transformedRadiationLeakage = null;

          const leakageCell = (row: any, ...keys: string[]) => {
            for (const k of keys) {
              const v = row[k];
              if (v != null && v !== "") {
                if (typeof v === "object" && v !== null && "value" in v) return String((v as { value?: unknown }).value ?? "");
                return String(v);
              }
            }
            return "";
          };

          if (tubeHousingData && typeof tubeHousingData === "object") {
            const rawRows =
              tubeHousingData.leakageMeasurements ||
              tubeHousingData.leakageRows ||
              tubeHousingData.readings ||
              tubeHousingData.measurements ||
              [];
            const leakageRows = Array.isArray(rawRows) ? rawRows : [];

            const sh = tubeHousingData.settings;
            const firstSettings = Array.isArray(sh) ? sh[0] : sh;
            const tolRaw = tubeHousingData.toleranceValue ?? tubeHousingData.tolerance?.value ?? "1.0";
            const toleranceValue = parseFloat(String(tolRaw)) || 1.0;
            const toleranceOperator =
              tubeHousingData.toleranceOperator ||
              tubeHousingData.tolerance?.operator ||
              "less than or equal to";

            const processedRows = leakageRows.map((row: any) => {
              const left = leakageCell(row, "left", "Left");
              const right = leakageCell(row, "right", "Right");
              const front = leakageCell(row, "front", "Front");
              const back = leakageCell(row, "back", "Back");
              const top = leakageCell(row, "top", "Top");
              const values = [left, right, front, back, top]
                .map((v) => parseFloat(v) || 0)
                .filter((v) => v > 0);

              const maxReading = values.length > 0 ? Math.max(...values) : 0;
              const maxStr = maxReading > 0 ? maxReading.toFixed(2) : "";

              let remark = row.remark ?? row.Remarks ?? row.remarks ?? "";
              if (!remark && maxReading > 0) {
                const maxVal = parseFloat(String(row.max || maxStr));
                if (!Number.isNaN(maxVal)) {
                  if (toleranceOperator === "less than or equal to") {
                    remark = maxVal <= toleranceValue ? "Pass" : "Fail";
                  } else if (toleranceOperator === "greater than or equal to") {
                    remark = maxVal >= toleranceValue ? "Pass" : "Fail";
                  }
                }
              }

              return {
                ...row,
                location: row.location || row.Location || "",
                left,
                right,
                front,
                back,
                top,
                max: row.max != null && row.max !== "" ? String(row.max) : maxStr,
                remark: remark || (maxReading === 0 ? "" : "Pass"),
              };
            });

            transformedRadiationLeakage = {
              ...tubeHousingData,
              leakageRows: processedRows,
              maxRadiationLeakage:
                tubeHousingData.maxRadiationLeakage ||
                tubeHousingData.maxLeakageResult ||
                tubeHousingData.finalRemark ||
                "",
              fcd:
                tubeHousingData.fcd ??
                firstSettings?.fcd ??
                firstSettings?.FCD ??
                "",
              kv:
                tubeHousingData.kv ??
                firstSettings?.kv ??
                firstSettings?.kV ??
                firstSettings?.KV ??
                "",
              ma:
                tubeHousingData.ma ??
                firstSettings?.ma ??
                firstSettings?.mA ??
                "",
              time:
                tubeHousingData.time ??
                firstSettings?.time ??
                firstSettings?.Time ??
                "",
              workload: tubeHousingData.workload ?? tubeHousingData.workloadValue ?? "",
              workloadUnit: tubeHousingData.workloadUnit || "mA in one hour",
              toleranceValue: String(tolRaw),
              toleranceOperator,
              toleranceTime: tubeHousingData.toleranceTime ?? "1",
            };
          }

          // Extract test data from populated response
          setTestData({
            accuracyOfIrradiationTime: data.AccuracyOfIrradiationTimeOArm || null,
            exposureRateTableTop: data.ExposureRateTableTopOArm || null,
            highContrastResolution: data.HighContrastResolutionOArm || null,
            lowContrastResolution: data.LowContrastResolutionOArm || null,
            outputConsistency: data.OutputConsistencyForOArm || null,
            totalFilteration: data.TotalFilterationForOArm || null,
            operatingPotential: data.TotalFilterationForOArm || null, // Shared document for O-Arm
            tubeHousingLeakage: transformedRadiationLeakage,
            linearityOfMasLoading: data.LinearityOfmAsLoadingOArm || null,
          });
          onReportLoaded?.();
        } else {
          setNotFound(true);
        }
      } catch (err) {
        console.error("Failed to load O-Arm report:", err);
        setNotFound(true);
      } finally {
        setLoading(false);
        setIsRefreshing(false);
      }
    };

    fetchReport();
  }, [serviceId, refreshKey]);

  const formatDate = (dateStr: string) => (!dateStr ? "-" : new Date(dateStr).toLocaleDateString("en-GB"));

  // Safely extract value from potential Mongoose {value, _id} objects
  const safeVal = (v: any): string => {
    if (v == null || v === "") return "-";
    if (typeof v === "object" && "value" in v) {
      const inner = (v as { value?: unknown }).value;
      return inner == null || inner === "" ? "-" : String(inner);
    }
    return String(v);
  };

  /** Tube leakage table: show 0 and other numbers; avoid `x || "-"` hiding valid zeros. */
  const leakReadingCell = (v: any): string => {
    if (v == null || v === "") return "-";
    if (typeof v === "object" && v !== null && "value" in v) {
      const inner = (v as { value?: unknown }).value;
      if (inner == null || inner === "") return "-";
      return String(inner);
    }
    return String(v);
  };
  useEmbeddedReportPdfAutoSave({
    embedded,
    autoSavePdfToken,
    serviceId,
    report,
    loading,
    isRefreshing,
    reportContentId,
    pdfFilenamePrefix,
    saveReportPdf,
    onPdfSaveComplete,
  });


  const downloadPDF = async () => {
    try {
      if (!serviceId || !report) return;
      await saveGeneratedReportPdfToDb({
        serviceId,
        reportContentId,
        testReportNumber: report.testReportNumber,
        pdfFilenamePrefix,
        saveReportPdf,
      });
    } catch (error) {
      console.error("PDF Error:", error);
      alert("Failed to generate PDF. Please try again.");
    }
  };
  if (!embedded) {
    if (loading) return <div className="min-h-screen flex items-center justify-center text-2xl font-semibold">Loading O-Arm Report...</div>;
    if (notFound || !report) {
    return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
    <div className="bg-white p-10 rounded-lg shadow-xl text-center">
    <h2 className="text-2xl font-bold text-red-600 mb-4">Report Not Found</h2>
    <p>Please generate and save the report header first.</p>
    <button onClick={() => window.history.back()} className="mt-6 px-8 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
    Go Back
    </button>
    </div>
    </div>
    );
    }
  } else if (!report || isRefreshing) {
    return null;
  }

  const toolsArray = report.toolsUsed || [];
  const notesArray = report.notes && report.notes.length > 0 ? report.notes : defaultNotes;
  const leadOwnerRole = String(
    report?.leadOwnerType ||
    report?.leadOwnerRole ||
    report?.leadOwner?.role ||
    report?.leadOwner?.leadOwnerType ||
    report?.leadOwner ||
    ""
  ).trim().toLowerCase();
  const leadOwnerName = String(
    report?.leadOwner?.name ||
    report?.leadOwner?.fullName ||
    report?.leadOwner?.companyName ||
    report?.leadOwner ||
    ""
  ).trim();
  const isManufacturerLeadOwner =
    leadOwnerRole === "manufacturer" ||
    leadOwnerName.toLowerCase() === "manufacturer" ||
    !!String(report?.manufacturerName || "").trim();
  const manufacturerDisplayName =
    report?.manufacturerName ||
    report?.leadOwnerName ||
    report?.leadOwner?.name ||
    report?.leadOwner?.fullName ||
    report?.leadOwner?.companyName ||
    "-";
  const testingSiteName = report?.hospitalName || report?.customerName || "-";
  const testingSiteAddress = report?.fullAddress || report?.address || "-";
  const todayDate = formatDate(new Date().toISOString());
  const extractCity = (raw: string) => {
    if (!raw || raw === "N/A") return "";
    const parts = raw.split(",").map(p => p.trim()).filter(Boolean);
    if (parts.length === 0) return "";
    const alphaParts = parts.filter(p => /[A-Za-z]/.test(p) && !/^\d{6}$/.test(p.replace(/\s+/g, "")));
    if (alphaParts.length === 0) return "";
    const stateOrCountry = /^(india|bharat|uttar pradesh|up|delhi|new delhi|haryana|maharashtra|karnataka|tamil nadu|kerala|gujarat|rajasthan|punjab|bihar|west bengal|telangana|andhra pradesh|odisha|jharkhand|chhattisgarh|madhya pradesh|goa|assam|jammu and kashmir|ladakh|himachal pradesh|uttarakhand|manipur|meghalaya|mizoram|nagaland|sikkim|tripura|arunachal pradesh)$/i;
    const city = [...alphaParts].reverse().find(p => !stateOrCountry.test(p));
    return city || alphaParts[alphaParts.length - 1];
  };
  const customerCity = extractCity(report?.location || "") || extractCity(report?.address || "") || "-";
  const placeValue = report?.city && String(report.city).trim() !== "" ? String(report.city).trim() : customerCity;

  const ReportPage: React.FC<{ isLast?: boolean; children: React.ReactNode }> = ({ isLast, children }) => (
    <div
      className={`bg-white shadow-2xl print:shadow-none ${isLast ? "report-pdf-last-page-shell" : "report-pdf-page-shell"}`}
      style={{
        pageBreakAfter: "always",
        display: "flex",
        flexDirection: "column",
        width: "210mm",
        boxSizing: "border-box",
        minHeight: "297mm",
        margin: "20px auto",
        padding: "15mm 20mm",
      }}
    >
      <ReportPdfPageHeader report={report as any} formatDate={formatDate} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", width: "100%" }}>
        {children}
      </div>
      {isLast ? (
        <ReportPdfPageFooterEnd todayDate={todayDate} customerCity={placeValue} />
      ) : (
        <ReportPdfPageFooter todayDate={todayDate} customerCity={placeValue} />
      )}
    </div>
  );

  const SectionTitle = ({ title }: { title: string }) => (
    <h2 className="font-bold mb-1 text-[12px]">{title}</h2>
  );

  return (
    <>
      {/* Floating Buttons */}
      {!embedded && (

        <div className="fixed bottom-8 right-8 print:hidden z-50 flex flex-col gap-4">
        {/* <button onClick={() => window.print()} className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xl py-5 px-12 rounded-xl shadow-2xl">
          Print
        </button> */}
        <button onClick={downloadPDF} className="download-pdf-btn bg-green-600 hover:bg-green-700 text-white font-bold text-xl py-5 px-12 rounded-xl shadow-2xl">
          Download PDF
        </button>
      </div>
      )}

      <div id={reportContentId} className="fixed-report-pdf">
        {/* PAGE 1 - MAIN REPORT */}
        <ReportPage>
          <h1 className="text-center font-bold underline mb-2" style={{ fontSize: "15px" }}>
            QA TEST REPORT FOR O-ARM X-RAY EQUIPMENT
          </h1>
          <p className="text-center italic mb-4" style={{ fontSize: "9px" }}>
            (Periodic Quality Assurance shall be carried out at least once in two years as per AERB guidelines)
          </p>

          <section className="mb-3 text-[10px]">
            <SectionTitle title="1. Customer Details" />
            <div className="space-y-[2px]">
              {[
                ...(isManufacturerLeadOwner ? [["Name of the customer", manufacturerDisplayName]] : []),
                ["Name of the testing site", testingSiteName],
                ["Address of the testing site", testingSiteAddress],
              ].map(([label, value], index) => (
                <div key={String(label)} className="flex">
                  <div className="w-6 text-right pr-1 font-semibold">1.{index + 1}</div>
                  <div className="w-64 font-semibold">{label}</div>
                  <div className="px-1 font-semibold">:</div>
                  <div className="flex-1 break-words">{value}</div>
                </div>
              ))}
            </div>
          </section>

          <section className="mb-3 text-[10px]">
            <SectionTitle title="2. Customer Reference" />
            <div className="space-y-1">
              <div className="flex">
                <div className="w-6 text-right pr-1">2.1</div>
                <div className="w-64">SRF No.</div>
                <div className="px-1">:</div>
                <div className="flex-1">{report.srfNumber}</div>
                <div className="w-20">SRF Date</div>
                <div className="px-1">:</div>
                <div className="w-28">{formatDate(report.srfDate)}</div>
              </div>
              <div className="flex">
                <div className="w-6 text-right pr-1">2.2</div>
                <div className="w-64">Test Report No.</div>
                <div className="px-1">:</div>
                <div className="flex-1">{report.testReportNumber}</div>
                <div className="w-20">Issue Date</div>
                <div className="px-1">:</div>
                <div className="w-28">{formatDate(report.issueDate)}</div>
              </div>
            </div>
          </section>

          <section className="mb-3 text-[10px]">
            <SectionTitle title="3. Details Of Device Under Test" />
            <div className="space-y-[2px]">
              {[
                ["Nomenclature / Type of equipment", report.nomenclature],
                ["Make", report.make || "-"],
                ["Model", report.model],
                ["Sl. No.", report.slNumber],
                ["Condition of Test Item", report.condition],
                ["Testing Procedure No.", report.testingProcedureNumber || "-"],
                ["Engineer's Name", report.engineerNameRPId || "-"],
                ["RP ID", report.rpId || "-"],
                ["No. of pages", report.pages || "-"],
                ["QA Test Date", formatDate(report.testDate)],
                ["QA Test Due Date", formatDate(report.testDueDate)],
                ["Testing done at Location", report.location],
                ["Temperature (°C)", report.temperature || "-"],
                ["Humidity in RH (%)", report.humidity || "-"],
              ].map(([label, value], index) => (
                <div key={String(label)} className="flex">
                  <div className="w-6 text-right pr-1">3.{index + 1}</div>
                  <div className="w-64">{label}</div>
                  <div className="px-1">:</div>
                  <div className="flex-1 break-words">{value}</div>
                </div>
              ))}
            </div>
          </section>

          <section className="mb-3">
            <h2 className="font-bold mb-4" style={{ fontSize: "12px" }}>4. Standards / Tools Used</h2>
            <table className="compact-table" style={{ fontSize: "11px", tableLayout: "fixed", borderCollapse: "collapse", borderSpacing: "0", width: "100%", border: "0.1px solid #666", textAlign: "center" }}>
              <thead>
                <tr>
                  {["Sl No.", "Nomenclature", "Make", "Model", "Sr. No.", "Certificate No.", "Valid Till"].map((h, i) => (
                    <th
                      key={h}
                      style={{ fontWeight: 700, border: "0.1px solid #666", fontSize: "9px", lineHeight: "1.2", whiteSpace: "normal", wordBreak: "break-word", overflowWrap: "anywhere", padding: "3px 4px", width: ["6%", "18%", "14%", "12%", "12%", "24%", "14%"][i] }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {toolsArray.length > 0 ? (
                  toolsArray.map((tool, i) => (
                    <tr key={i}>
                      <td style={{ border: "0.1px solid #666", fontSize: "11px", lineHeight: "1.3", padding: "4px 6px 4px 6px" }}>{i + 1}</td>
                      <td style={{ border: "0.1px solid #666", fontSize: "11px", lineHeight: "1.3", padding: "4px 6px 4px 6px" }}>{tool.nomenclature}</td>
                      <td style={{ border: "0.1px solid #666", fontSize: "11px", lineHeight: "1.3", padding: "4px 6px 4px 6px" }}>{tool.make || "-"}</td>
                      <td style={{ border: "0.1px solid #666", fontSize: "11px", lineHeight: "1.3", padding: "4px 6px 4px 6px" }}>{tool.model || "-"}</td>
                      <td style={{ border: "0.1px solid #666", fontSize: "11px", lineHeight: "1.3", padding: "4px 6px 4px 6px" }}>{tool.SrNo}</td>
                
                      <td style={{ border: "0.1px solid #666", fontSize: "11px", lineHeight: "1.3", padding: "4px 6px 4px 6px", whiteSpace: "normal", wordBreak: "break-all", overflowWrap: "anywhere" }}>{tool.calibrationCertificateNo}</td>
                      <td style={{ border: "0.1px solid #666", fontSize: "11px", lineHeight: "1.3", padding: "4px 6px 4px 6px" }}>{formatDate(tool.calibrationValidTill)}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={8} style={{ border: "0.1px solid #666", fontSize: "11px", lineHeight: "1.3", padding: "4px 6px 4px 6px" }}>
                      No tools recorded
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>

          <div style={{ marginTop: "auto" }}>
            <ReportPdfPageNoteQR report={report as any} />
          </div>
        </ReportPage>

        {/* PAGE 2+ - SUMMARY TABLE */}
        <ReportPage>
          <div className="report-pdf-last-main" style={{ width: "100%", flex: 1 }}>
            <MainTestTableForOArm
              testData={testData}
              hasTimer={(() => {
                if (typeof report?.hasTimer === "boolean") return report.hasTimer;
                const lin = testData.linearityOfMasLoading;
                if (!lin) return false;
                const sel = String(lin.selection || "").trim().toLowerCase();
                if (sel === "ma") return true;
                if (sel === "mas") return false;
                const t1 = Array.isArray(lin.table1) ? lin.table1[0] : lin.table1;
                return !!(t1 && String(t1.time ?? "").trim() !== "");
              })()}
            />
          </div>
        </ReportPage>

        {/* DETAILED TEST RESULTS (PART 1) - Tests 1, 2, 3 */}
        <ReportPage>
          <div className="report-pdf-last-main" style={{ width: "100%", flex: 1 }}>
            <h2 className="font-bold text-center underline mb-4" style={{ fontSize: "16px" }}>DETAILED TEST RESULTS</h2>

            {/* 1. Accuracy of Irradiation Time */}
            {testData.accuracyOfIrradiationTime && (
              <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>1. Accuracy of Irradiation Time</h3>
                {testData.accuracyOfIrradiationTime.testConditions && (
                  <div className="mb-6 print:mb-1 bg-gray-50 p-4 print:p-1 rounded border overflow-x-auto" style={{ marginBottom: '4px', padding: '2px 4px' }}>
                    <p className="font-semibold mb-2 print:mb-0.5 print:text-xs" style={{ marginBottom: '2px', fontSize: '8px' }}>Test Conditions:</p>
                    <table className="w-full border border-black text-sm print:text-[9px]" style={{ fontSize: '11px', borderCollapse: 'collapse', borderSpacing: 0 }}>
                      <thead className="bg-gray-100">
                        <tr>
                          <th className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>FFD (cm)</th>
                          <th className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>kV</th>
                          <th className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>mA</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>{testData.accuracyOfIrradiationTime.testConditions.fcd || "-"}</td>
                          <td className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>{testData.accuracyOfIrradiationTime.testConditions.kv || "-"}</td>
                          <td className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px' }}>{testData.accuracyOfIrradiationTime.testConditions.ma || "-"}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
                {testData.accuracyOfIrradiationTime.irradiationTimes?.length > 0 && (() => {
                  const tol = testData.accuracyOfIrradiationTime.tolerance;
                  const tolOp = tol?.operator || "<=";
                  const tolVal = parseFloat(tol?.value ?? "10");

                  const calcError = (set: string, meas: string): string => {
                    const s = parseFloat(set);
                    const m = parseFloat(meas);
                    if (isNaN(s) || isNaN(m) || s === 0) return "-";
                    return Math.abs((m - s) / s * 100).toFixed(2);
                  };

                  const getRemark = (errorPct: string): string => {
                    if (errorPct === "-" || isNaN(tolVal)) return "-";
                    const err = parseFloat(errorPct);
                    if (isNaN(err)) return "-";
                    switch (tolOp) {
                      case ">": return err > tolVal ? "PASS" : "FAIL";
                      case "<": return err < tolVal ? "PASS" : "FAIL";
                      case ">=": return err >= tolVal ? "PASS" : "FAIL";
                      case "<=": return err <= tolVal ? "PASS" : "FAIL";
                      default: return "-";
                    }
                  };

                  return (
                    <div className="overflow-x-auto mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                      <table className="w-full border-2 border-black text-sm print:text-[9px] compact-table" style={{ fontSize: '11px', tableLayout: 'fixed', borderCollapse: 'collapse', borderSpacing: '0' }}>
                        <thead className="bg-gray-100">
                          <tr>
                            <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Set Time (sec)</th>
                            <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Measured Time (sec)</th>
                            <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>% Error</th>
                            <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Remarks</th>
                          </tr>
                        </thead>
                        <tbody>
                          {testData.accuracyOfIrradiationTime.irradiationTimes.map((row: any, i: number) => {
                            const error = calcError(String(row.setTime ?? ''), String(row.measuredTime ?? ''));
                            const remark = getRemark(error);
                            return (
                              <tr key={i} className="text-center">
                                <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.setTime || "-"}</td>
                                <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.measuredTime || "-"}</td>
                                <td className="border border-black p-2 print:p-1 text-center font-medium" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{error !== "-" ? `${error}%` : "-"}</td>
                                <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>
                                  <span className={remark === "PASS" ? "text-green-600 font-semibold" : remark === "FAIL" ? "text-red-600 font-semibold" : ""}>
                                    {remark}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  );
                })()}
                {testData.accuracyOfIrradiationTime.tolerance && (
                  <div className="bg-gray-50 p-4 print:p-1 rounded border" style={{ padding: '2px 4px', marginTop: '4px' }}>
                    <p className="text-sm print:text-[9px]" style={{ fontSize: '11px', margin: '2px 0' }}>
                      <strong>Tolerance:</strong> Error {testData.accuracyOfIrradiationTime.tolerance.operator || "<="} {testData.accuracyOfIrradiationTime.tolerance.value || "-"}%
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* 2. Accuracy of Operating Potential */}
            {testData.totalFilteration?.measurements?.length > 0 && (
              <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>2. Accuracy of Operating Potential</h3>
                <div className="mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                    <div className="overflow-x-auto mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                      <table className="w-full border-2 border-black text-sm print:text-[9px] compact-table" style={{ fontSize: '11px', tableLayout: 'fixed', borderCollapse: 'collapse', borderSpacing: '0' }}>
                        <thead className="bg-gray-100">
                          <tr>
                            <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Applied kVp</th>
                            {testData.totalFilteration.mAStations?.map((ma: string, idx: number) => (
                              <th key={idx} className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{ma}</th>
                            ))}
                            <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Average kVp</th>
                            <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Remarks</th>
                          </tr>
                        </thead>
                        <tbody>
                          {testData.totalFilteration.measurements.map((row: any, i: number) => (
                            <tr key={i} className="text-center" style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                              <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.appliedKvp || "-"}</td>
                              {testData.totalFilteration.mAStations?.map((_: string, idx: number) => (
                                <td key={idx} className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.measuredValues?.[idx] || "-"}</td>
                              ))}
                              <td className="border border-black p-2 print:p-1 font-semibold text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.averageKvp || "-"}</td>
                              <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>
                                <span className={row.remarks === "Pass" || row.remarks === "PASS" ? "text-green-600 font-semibold" : row.remarks === "Fail" || row.remarks === "FAIL" ? "text-red-600 font-semibold" : ""}>
                                  {row.remarks || "-"}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {testData.totalFilteration.tolerance && (
                      <div className="bg-gray-50 p-4 print:p-1 rounded border" style={{ padding: '2px 4px', marginTop: '4px' }}>
                        <p className="text-sm print:text-[9px]" style={{ fontSize: '11px', margin: '2px 0' }}>
                          <strong>Tolerance:</strong> {normalizePlusMinusSign(testData.totalFilteration.tolerance.sign)}  {testData.totalFilteration.tolerance.value || "-"}kVp
                        </p>
                      </div>
                    )}
                  </div>
              </div>
            )}

            {/* 3. Total Filtration */}
            {testData.totalFilteration?.totalFiltration && (() => {
                  const tf = testData.totalFilteration.totalFiltration;
                  const ft = testData.totalFilteration.filtrationTolerance || {};
                  const atKvpDisplay =
                    tf.atKvp ??
                    tf.atkVp ??
                    tf.kVp ??
                    tf.kvp ??
                    tf.appliedKvp ??
                    tf.appliedKv ??
                    "";
                  const measuredStr = String(tf.required ?? "");
                  const { remark: filtrationRemark, requiredMmAl: requiredTol } = evaluateTotalFiltrationPassFail(
                    atKvpDisplay,
                    measuredStr,
                    ft
                  );

                  return (
                    <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                      <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>3. Total Filtration</h3>
                      <div className="border border-black rounded" style={{ padding: '4px 6px', marginTop: '4px' }}>
                      <table className="w-full border border-black text-sm compact-table" style={{ fontSize: '11px', borderCollapse: 'collapse', borderSpacing: '0' }}>
                        <tbody>
                          <tr>
                            <td className="border border-black font-medium" style={{ padding: '0px 4px', fontSize: '11px' }}>At kVp</td>
                            <td className="border border-black text-center" style={{ padding: '0px 4px', fontSize: '11px' }}>
                              {atKvpDisplay ? `${atKvpDisplay} kVp` : "-"}
                            </td>
                          </tr>
                          <tr>
                            <td className="border border-black font-medium" style={{ padding: '0px 4px', fontSize: '11px' }}>Measured Total Filtration</td>
                            <td className="border border-black text-center" style={{ padding: '0px 4px', fontSize: '11px' }}>{tf.required || "-"} mm Al</td>
                          </tr>
                          <tr>
                            <td className="border border-black font-medium" style={{ padding: '0px 4px', fontSize: '11px' }}>Required (Tolerance)</td>
                            <td className="border border-black text-center" style={{ padding: '0px 4px', fontSize: '11px' }}>
                              {!isNaN(requiredTol) ? `≥ ${requiredTol} mm Al` : "-"}
                            </td>
                          </tr>
                          <tr>
                            <td className="border border-black font-medium" style={{ padding: '0px 4px', fontSize: '11px' }}>Result</td>
                            <td className="border border-black text-center font-bold" style={{ padding: '0px 4px', fontSize: '11px' }}>
                              <span className={filtrationRemark === "PASS" ? "text-green-600" : filtrationRemark === "FAIL" ? "text-red-600" : ""}>
                                {filtrationRemark}
                              </span>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                      {/* Filtration Tolerance Reference */}
                      <div style={{ marginTop: '4px', fontSize: '10px', color: '#555' }}>
                        <span className="font-semibold">Tolerance criteria: </span>
                        {ft.forKvGreaterThan70 ?? "1.5"} mm Al for kV ≤ {ft.kvThreshold1 ?? "70"} |&nbsp;
                        {ft.forKvBetween70And100 ?? "2.0"} mm Al for {ft.kvThreshold1 ?? "70"} &lt; kV ≤ {ft.kvThreshold2 ?? "100"} |&nbsp;
                        {ft.forKvGreaterThan100 ?? "2.5"} mm Al for kV &gt; {ft.kvThreshold2 ?? "100"}
                      </div>
                      </div>
                    </div>
                  );
                })()}

          </div>
        </ReportPage>

        {/* DETAILED TEST RESULTS (PART 2) - Test 4 */}
        <ReportPage>
          <div className="report-pdf-last-main" style={{ width: "100%", flex: 1 }}>
            {/* 4. Linearity of mA/mAs Loading — table1 (Test Conditions) + table2 with Measured Values like RadiographyFixed */}
            {testData.linearityOfMasLoading && (() => {
              const lin = testData.linearityOfMasLoading;
              const t1 = lin.table1?.[0];
              const sel = String(lin.selection || "").trim().toLowerCase();
              const hasTimeInTable1 = !!(t1 && String(t1.time ?? "").trim() !== "");
              // Prefer saved selection; if missing, infer mA when Time is present
              const isMaLinear =
                sel === "ma" || (sel !== "mas" && hasTimeInTable1);
              const linearitySectionTitle = isMaLinear
                ? "4. Linearity of mA Loading"
                : "4. Linearity of mAs Loading";
              const firstColHeader = isMaLinear ? "mA" : "mAs range";
              const timeSec = parseFloat(String(t1?.time ?? ""));
              const hasValidTimer = !isNaN(timeSec) && timeSec > 0;
              const xColHeader = isMaLinear
                ? (hasValidTimer ? "X (mGy/(mA*s))" : "X (mGy/mA)")
                : "X (mGy/mAs)";
              const showTimeCol = isMaLinear;
              return (
                <div className="mb-16 print:mb-12 test-section">
                  <h3 className="text-lg font-bold mb-4 print:mb-1 print:text-sm" style={{ fontSize: '14px', marginBottom: '4px' }}>{linearitySectionTitle}</h3>
                  {lin.table1 && lin.table1.length > 0 && (
                    <div className="mb-4 print:mb-1" style={{ marginBottom: '6px' }}>
                      <p className="font-semibold mb-1 text-sm print:text-xs" style={{ fontSize: '11px', marginBottom: '3px' }}>Test Conditions:</p>
                      <table className="border border-black text-sm print:text-[9px] compact-table" style={{ fontSize: '11px', borderCollapse: 'collapse', borderSpacing: '0' }}>
                        <thead className="bg-gray-100">
                          <tr>
                            <th className="border border-black px-4 py-1 text-center" style={{ padding: '0px 8px', fontSize: '11px' }}>FCD (cm)</th>
                            <th className="border border-black px-4 py-1 text-center" style={{ padding: '0px 8px', fontSize: '11px' }}>kV</th>
                            {showTimeCol && <th className="border border-black px-4 py-1 text-center" style={{ padding: '0px 8px', fontSize: '11px' }}>Time (sec)</th>}
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td className="border border-black px-4 py-1 text-center font-medium" style={{ padding: '0px 8px', fontSize: '11px' }}>{t1?.fcd || "-"}</td>
                            <td className="border border-black px-4 py-1 text-center font-medium" style={{ padding: '0px 8px', fontSize: '11px' }}>{t1?.kv || "-"}</td>
                            {showTimeCol && <td className="border border-black px-4 py-1 text-center font-medium" style={{ padding: '0px 8px', fontSize: '11px' }}>{t1?.time || "-"}</td>}
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  )}

                  {lin.table2?.length > 0 && (() => {
                    const measHeadersArr = lin.measHeaders && Array.isArray(lin.measHeaders) ? lin.measHeaders : [];
                    const numMeas = measHeadersArr.length || Math.max(0, ...(lin.table2 || []).map((r: any) => (r.measuredOutputs && Array.isArray(r.measuredOutputs) ? r.measuredOutputs.length : 0)));
                    const formatVal = (val: any) => (val === undefined || val === null || String(val).trim() === "" ? "-" : String(val));
                    const rowApplied = (row: any) => row.mAsApplied ?? row.ma ?? row.mAsRange ?? "";
                    
                    return (
                      <div className="overflow-x-auto mb-6 print:mb-1 print:overflow-visible" style={{ marginBottom: '4px' }}>
                        <table className="w-full border-2 border-black compact-table force-small-text" style={{ fontSize: '10px', tableLayout: 'fixed', width: '100%' }}>
                          <thead className="bg-gray-100">
                            <tr>
                              <th className="border border-black p-1.5 print:p-[3px] text-center" style={{ fontSize: '10px', padding: '5px' }}>{firstColHeader}</th>
                              {Array.from({ length: numMeas }, (_, idx) => (
                                <th key={idx} className="border border-black p-1.5 print:p-[3px] text-center" style={{ fontSize: '10px', padding: '5px' }}>{measHeadersArr[idx] || `Meas ${idx + 1}`}</th>
                              ))}
                              <th className="border border-black p-1.5 print:p-[3px] text-center" style={{ fontSize: '10px', padding: '5px' }}>Average Output</th>
                              <th className="border border-black p-1.5 print:p-[3px] text-center" style={{ fontSize: '10px', padding: '5px' }}>{xColHeader}</th>
                              <th className="border border-black p-1.5 print:p-[3px] text-center" style={{ fontSize: '10px', padding: '5px' }}>X Max</th>
                              <th className="border border-black p-1.5 print:p-[3px] text-center" style={{ fontSize: '10px', padding: '5px' }}>X Min</th>
                              <th className="border border-black p-1.5 print:p-[3px] text-center" style={{ fontSize: '10px', padding: '5px' }}>CoL</th>
                              <th className="border border-black p-1.5 print:p-[3px] text-center" style={{ fontSize: '10px', padding: '5px' }}>Remarks</th>
                            </tr>
                          </thead>
                          <tbody>
                            {lin.table2.map((row: any, i: number) => {
                              const outputs = row.measuredOutputs && Array.isArray(row.measuredOutputs) ? row.measuredOutputs : [];
                              return (
                                <tr key={i} className="text-center" style={{ fontSize: '10px' }}>
                                  <td className="border border-black p-1.5 print:p-[3px] text-center" style={{ fontSize: '10px', padding: '5px' }}>{formatVal(rowApplied(row))}</td>
                                  {Array.from({ length: numMeas }, (_, idx) => (
                                    <td key={idx} className="border border-black p-1.5 print:p-[3px] text-center" style={{ fontSize: '10px', padding: '5px' }}>{formatVal(outputs[idx])}</td>
                                  ))}
                                  <td className="border border-black p-1.5 print:p-[3px] text-center" style={{ fontSize: '10px', padding: '5px' }}>{formatVal(row.average)}</td>
                                  <td className="border border-black p-1.5 print:p-[3px] text-center" style={{ fontSize: '10px', padding: '5px' }}>{formatVal(row.x)}</td>
                                  {i === 0 ? (
                                    <>
                                      <td rowSpan={lin.table2.length} className="border border-black p-1.5 print:p-[3px] text-center" style={{ fontSize: '10px', padding: '5px', verticalAlign: 'middle' }}>{formatVal(lin.xMax)}</td>
                                      <td rowSpan={lin.table2.length} className="border border-black p-1.5 print:p-[3px] text-center" style={{ fontSize: '10px', padding: '5px', verticalAlign: 'middle' }}>{formatVal(lin.xMin)}</td>
                                      <td rowSpan={lin.table2.length} className="border border-black p-1.5 print:p-[3px] text-center" style={{ fontSize: '10px', padding: '5px', verticalAlign: 'middle' }}>{formatVal(lin.col)}</td>
                                      <td rowSpan={lin.table2.length} className={`border border-black p-1.5 print:p-[3px] text-center font-bold ${lin.remarks === 'Pass' || lin.remarks === 'PASS' ? 'text-green-600' : 'text-red-600'}`} style={{ fontSize: '10px', padding: '5px', verticalAlign: 'middle' }}>{lin.remarks || "-"}</td>
                                    </>
                                  ) : null}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}
                  
                  {lin.tolerance && (
                    <div className="bg-gray-50 p-4 print:p-1 rounded border">
                      <p className="text-sm print:text-[10px]" style={{ fontSize: '10px' }}>
                        <strong>Tolerance (CoL):</strong> {lin.toleranceOperator || ""} {lin.tolerance || "0.1"}
                      </p>
                    </div>
                  )}
                </div>
              );
            })()}

          </div>
        </ReportPage>

        {/* DETAILED TEST RESULTS (PART 3) - Tests 5, 6 */}
        <ReportPage>
          <div className="report-pdf-last-main" style={{ width: "100%", flex: 1 }}>
            {/* 5. Output Consistency — same columns as Generate: parameters + kVp, mA, Meas 1..N, Mean, COV, Remark */}
            {testData.outputConsistency && (
              <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>5. Consistency of Radiation Output</h3>
                {testData.outputConsistency.parameters && (
                  <div className="mb-3 print:mb-1" style={{ marginBottom: '4px' }}>
                    <table className="border border-black text-sm print:text-[9px] compact-table" style={{ fontSize: '11px', borderCollapse: 'collapse', borderSpacing: '0' }}>
                      <thead className="bg-gray-100">
                        <tr>
                          <th className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px', fontSize: '11px' }}>FFD (cm)</th>
                          <th className="border border-black px-2 py-1 text-center" style={{ padding: '0px 1px', fontSize: '11px' }}>Time (s)</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="border border-black px-2 py-1 text-center font-medium" style={{ padding: '0px 1px', fontSize: '11px' }}>{testData.outputConsistency.parameters.ffd ?? "-"}</td>
                          <td className="border border-black px-2 py-1 text-center font-medium" style={{ padding: '0px 1px', fontSize: '11px' }}>{testData.outputConsistency.parameters.time ?? "-"}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
                {testData.outputConsistency.outputRows?.length > 0 && (
                  <div className="overflow-x-auto mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                    <table className="w-full border-2 border-black text-sm print:text-[9px] compact-table" style={{ fontSize: '10px', tableLayout: 'auto', borderCollapse: 'collapse', borderSpacing: '0' }}>
                      <thead className="bg-gray-100">
                        <tr>
                          <th className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>kVp</th>
                          <th className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>mA</th>
                          {(() => {
                            const hdr = testData.outputConsistency.measurementHeaders;
                            const arr = Array.isArray(hdr) && hdr.length > 0 ? hdr : (testData.outputConsistency.outputRows[0]?.outputs && Array.isArray(testData.outputConsistency.outputRows[0].outputs))
                              ? Array.from({ length: testData.outputConsistency.outputRows[0].outputs.length }, (_, i) => `Meas ${i + 1}`)
                              : [];
                            return arr.map((h: string, hi: number) => (
                            <th key={hi} className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>{h}</th>
                          ));
                          })()}
                          <th className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>Mean (X̄)</th>
                          <th className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>COV</th>
                          <th className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>Remark</th>
                        </tr>
                      </thead>
                      <tbody>
                        {testData.outputConsistency.outputRows.map((row: any, i: number) => {
                          const outputs = Array.isArray(row.outputs) ? row.outputs : (row.outputs && typeof row.outputs === 'object' && !Array.isArray(row.outputs) ? Object.values(row.outputs) : []);
                          const headers = testData.outputConsistency.measurementHeaders || outputs.map((_: any, idx: number) => `Meas ${idx + 1}`);
                          return (
                            <tr key={i} className="text-center">
                              <td className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>{row.kvp || "-"}</td>
                              <td className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>{row.ma || "-"}</td>
                              {headers.map((_: string, hi: number) => (
                                <td key={hi} className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>{outputs[hi] ?? row[`meas${hi + 1}`] ?? "-"}</td>
                              ))}
                              <td className="border border-black p-1 font-semibold text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>{row.mean || "-"}</td>
                              <td className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>
                                {(() => {
                                  const covVal = row.cov ?? row.cv;
                                  if (covVal != null && covVal !== "") return covVal;

                                  const values: number[] = (Array.isArray(row.outputs) ? row.outputs : [])
                                    .map((v: any) => {
                                      if (v == null) return NaN;
                                      if (typeof v === "number") return v;
                                      if (typeof v === "string") return parseFloat(v);
                                      if (typeof v === "object" && "value" in v) return parseFloat((v as any).value);
                                      return NaN;
                                    })
                                    .filter((n: number) => !Number.isNaN(n));

                                  if (values.length === 0) return "-";
                                  const mean = values.reduce((a: number, b: number) => a + b, 0) / values.length;
                                  if (!mean) return "-";
                                  const variance = values.reduce((sum: number, n: number) => sum + Math.pow(n - mean, 2), 0) / values.length;
                                  const stdDev = Math.sqrt(variance);
                                  const computedCov = stdDev / mean;
                                  return Number.isFinite(computedCov) ? computedCov.toFixed(4) : "-";
                                })()}
                              </td>
                              <td className="border border-black p-1 text-center font-semibold" style={{ padding: '0px 2px', fontSize: '10px' }}>
                                <span className={row.remark === "Pass" || row.remark === "PASS" ? "text-green-600" : row.remark === "Fail" || row.remark === "FAIL" ? "text-red-600" : ""}>
                                  {row.remark || "-"}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                {testData.outputConsistency.tolerance != null && testData.outputConsistency.tolerance !== '' && (
                  <div className="bg-gray-50 p-4 print:p-1 rounded border" style={{ padding: '2px 4px', marginTop: '4px' }}>
                    <p className="text-sm print:text-[9px]" style={{ fontSize: '11px', margin: '2px 0' }}>
                      <strong>Acceptance Criteria:</strong>{" "}
                      {typeof testData.outputConsistency.tolerance === "object" && testData.outputConsistency.tolerance !== null ? (
                        <>CoV {testData.outputConsistency.tolerance.operator || "<="} {testData.outputConsistency.tolerance.value ?? "0.05"}</>
                      ) : (
                        <>CoV {"<="} {String(testData.outputConsistency.tolerance)}</>
                      )}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* 6. Tube Housing Leakage */}
            {testData.tubeHousingLeakage && (() => {
              const data = testData.tubeHousingLeakage;
              const rows =
                data.leakageRows ||
                data.leakageMeasurements ||
                data.readings ||
                data.measurements ||
                [];
              const maValue = parseFloat(String(data.ma ?? "").trim() || "0");
              const workloadValue = parseFloat(String(data.workload ?? "").trim() || "0");
              const toleranceValue = parseFloat(String(data.toleranceValue ?? "1.0").trim() || "1.0");

              const getSummaryForLocation = (locName: string) => {
                const row = rows.find((m: any) => m.location?.toLowerCase().includes(locName.toLowerCase()));
                if (!row) return null;
                const values = [row.left, row.right, row.front, row.back, row.top].map(v => parseFloat(v) || 0).filter(v => v > 0);
                const rowMax = values.length > 0 ? Math.max(...values) : 0;
                const resMR = maValue > 0 ? (workloadValue * rowMax) / (60 * maValue) : 0;
                const resMGy = resMR / 114;
                return { rowMax, resMR, resMGy };
              };

              const tubeSummary = getSummaryForLocation("Tube");
              const collimatorSummary = getSummaryForLocation("Collimator");

              return (
                <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                  <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>6. Tube Housing Leakage</h3>

                  <div className="mb-4 print:mb-1">
                    <div className="overflow-x-auto mb-2 print:mb-1">
                      <table className="border-2 border-black text-sm print:text-[8px] compact-table" style={{ fontSize: '10px', tableLayout: 'fixed', borderCollapse: 'collapse', borderSpacing: '0', maxWidth: '400px' }}>
                        <thead className="bg-gray-100">
                          <tr className="bg-blue-50">
                            <th className="border border-black p-1 text-center font-bold" style={{ padding: '0px 2px', fontSize: '10px' }}>FDD (cm)</th>
                            <th className="border border-black p-1 text-center font-bold" style={{ padding: '0px 2px', fontSize: '10px' }}>kV</th>
                            <th className="border border-black p-1 text-center font-bold" style={{ padding: '0px 2px', fontSize: '10px' }}>mA</th>
                            <th className="border border-black p-1 text-center font-bold" style={{ padding: '0px 2px', fontSize: '10px' }}>Time (Sec)</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="text-center" style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                            <td className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>{safeVal(data.fcd || data.fdd)}</td>
                            <td className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>{safeVal(data.kv)}</td>
                            <td className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>{safeVal(data.ma)}</td>
                            <td className="border border-black p-1 text-center" style={{ padding: '0px 2px', fontSize: '10px' }}>{safeVal(data.time)}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Workload and Tolerance Info */}
                  <div className="grid grid-cols-2 gap-4 mb-4 print:mb-1">
                    <div>
                      <p className="text-xs print:text-[8px]" style={{ fontSize: '10px' }}>
                        <strong>Workload:</strong> {data.workload || "-"} {data.workloadUnit || "mA in one hour"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs print:text-[8px]" style={{ fontSize: '10px' }}>
                        {/* <strong>Tolerance (mGy in 1 hr):</strong> {data.toleranceValue || "1.0"} {data.toleranceOperator === 'greater than or equal to' ? '' : ''} {data.toleranceTime || "1"} hr */}
                      </p>
                    </div>
                  </div>

                  {/* Exposure Level Table */}
                  <div className="overflow-x-auto mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                    <table className="w-full border-2 border-black text-sm print:text-[8px] compact-table" style={{ fontSize: '10px', tableLayout: 'fixed', borderCollapse: 'collapse', borderSpacing: '0' }}>
                      <thead className="bg-gray-100">
                        <tr className="bg-blue-50">
                          <th rowSpan={2} className="border border-black p-1 text-center font-bold" style={{ width: '15%', padding: '0px 2px', fontSize: '10px' }}>Location</th>
                          <th colSpan={5} className="border border-black p-1 text-center font-bold" style={{ padding: '0px 2px', fontSize: '10px' }}>Exposure Level (mR/hr)</th>
                          <th rowSpan={2} className="border border-black p-1 text-center font-bold" style={{ padding: '0px 2px', fontSize: '10px' }}>Result (mR in 1 hr)</th>
                          <th rowSpan={2} className="border border-black p-1 text-center font-bold" style={{ padding: '0px 2px', fontSize: '10px' }}>Result (mGy in 1 hr)</th>
                          <th rowSpan={2} className="border border-black p-1 text-center font-bold" style={{ padding: '0px 2px', fontSize: '10px' }}>Remarks</th>
                        </tr>
                        <tr className="bg-gray-50">
                          <th className="border border-black p-1 text-center font-bold" style={{ padding: '0px 2px', fontSize: '10px' }}>Left</th>
                          <th className="border border-black p-1 text-center font-bold" style={{ padding: '0px 2px', fontSize: '10px' }}>Right</th>
                          <th className="border border-black p-1 text-center font-bold" style={{ padding: '0px 2px', fontSize: '10px' }}>Front</th>
                          <th className="border border-black p-1 text-center font-bold" style={{ padding: '0px 2px', fontSize: '10px' }}>Back</th>
                          <th className="border border-black p-1 text-center font-bold" style={{ padding: '0px 2px', fontSize: '10px' }}>Top</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row: any, i: number) => {
                          const values = [row.left, row.right, row.front, row.back, row.top].map(v => parseFloat(v) || 0).filter(v => v > 0);
                          const rowMax = values.length > 0 ? Math.max(...values) : 0;
                          
                          let calculatedMR = "-";
                          let calculatedMGy = "-";
                          let remark =
                            row.remark != null && String(row.remark).trim() !== ""
                              ? String(row.remark)
                              : "-";

                          if (rowMax > 0 && maValue > 0 && workloadValue > 0) {
                            const resMR = (workloadValue * rowMax) / (60 * maValue);
                            calculatedMR = resMR.toFixed(3);
                            calculatedMGy = (resMR / 114).toFixed(4);
                            
                            if (remark === "-") {
                              const tolVal = toleranceValue || 1.0;
                              remark = (resMR / 114) <= tolVal ? "Pass" : "Fail";
                            }
                          }

                          return (
                            <tr key={i} className="text-center" style={{ fontSize: '10px' }}>
                              <td className="border border-black p-1 text-center font-medium" style={{ padding: '2px 4px', fontSize: '10px', borderColor: '#000000' }}>{row.location || "-"}</td>
                              <td className="border border-black p-1 text-center" style={{ padding: '2px 4px', fontSize: '10px', borderColor: '#000000' }}>{leakReadingCell(row.left)}</td>
                              <td className="border border-black p-1 text-center" style={{ padding: '2px 4px', fontSize: '10px', borderColor: '#000000' }}>{leakReadingCell(row.right)}</td>
                              <td className="border border-black p-1 text-center" style={{ padding: '2px 4px', fontSize: '10px', borderColor: '#000000' }}>{leakReadingCell(row.front)}</td>
                              <td className="border border-black p-1 text-center" style={{ padding: '2px 4px', fontSize: '10px', borderColor: '#000000' }}>{leakReadingCell(row.back)}</td>
                              <td className="border border-black p-1 text-center" style={{ padding: '2px 4px', fontSize: '10px', borderColor: '#000000' }}>{leakReadingCell(row.top)}</td>
                              <td className="border border-black p-1 text-center font-semibold" style={{ padding: '2px 4px', fontSize: '10px', borderColor: '#000000' }}>{calculatedMR}</td>
                              <td className="border border-black p-1 text-center font-semibold" style={{ padding: '2px 4px', fontSize: '10px', borderColor: '#000000' }}>{calculatedMGy}</td>
                              <td className="border border-black p-1 text-center" style={{ padding: '2px 4px', fontSize: '10px', borderColor: '#000000' }}>
                                <span className={remark === "Pass" || remark === "PASS" ? "text-green-600 font-semibold" : remark === "Fail" || remark === "FAIL" ? "text-red-600 font-semibold" : ""} style={{ fontSize: '10px' }}>
                                  {remark}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Calculation and Summary Blocks */}
                  <div className="space-y-4 print:space-y-1">
                    {/* Formula Block */}
                    <div className="bg-gray-50 p-4 print:p-1 rounded border border-gray-200">
                      <p className="text-sm print:text-[10px] font-bold mb-2 print:mb-1">Calculation Formula:</p>
                      <div className="bg-white p-3 print:p-1 border border-dashed border-gray-400 text-center font-mono text-sm print:text-[10px]">
                        Maximum Leakage (mR in 1 hr) = (Workload × Max Exposure) / (60 × mA)
                      </div>
                      <p className="text-[10px] print:text-[8px] mt-2 text-gray-600 italic">
                        Where: Workload = {workloadValue} mA in one hour | mA = {maValue} | 1 mGy = 114 mR
                      </p>
                    </div>

                    {/* Summary Blocks */}
                    <div className="grid grid-cols-2 gap-4 print:gap-1">
                      {tubeSummary && tubeSummary.rowMax > 0 && (
                        <div className="border border-blue-200 rounded p-3 print:p-1 bg-blue-50/30">
                          <p className="font-bold text-xs print:text-[9px] text-blue-800 mb-2">Tube Housing Summary:</p>
                          <div className="text-[11px] print:text-[8px] space-y-1">
                            <p>Max Measured: <strong>{tubeSummary.rowMax} mR/hr</strong></p>
                            <p>Result: ({workloadValue} × {tubeSummary.rowMax}) / (60 × {maValue}) = <strong>{tubeSummary.resMR.toFixed(3)} mR</strong></p>
                            <p>In mGy: {tubeSummary.resMR.toFixed(3)} / 114 = <span className="font-bold text-blue-700">{tubeSummary.resMGy.toFixed(4)} mGy</span></p>
                          </div>
                        </div>
                      )}
                      {collimatorSummary && collimatorSummary.rowMax > 0 && (
                        <div className="border border-indigo-200 rounded p-3 print:p-1 bg-indigo-50/30">
                          <p className="font-bold text-xs print:text-[9px] text-indigo-800 mb-2">Collimator Summary:</p>
                          <div className="text-[11px] print:text-[8px] space-y-1">
                            <p>Max Measured: <strong>{collimatorSummary.rowMax} mR/hr</strong></p>
                            <p>Result: ({workloadValue} × {collimatorSummary.rowMax}) / (60 × {maValue}) = <strong>{collimatorSummary.resMR.toFixed(3)} mR</strong></p>
                            <p>In mGy: {collimatorSummary.resMR.toFixed(3)} / 114 = <span className="font-bold text-indigo-700">{collimatorSummary.resMGy.toFixed(4)} mGy</span></p>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Tolerance Narrative */}
                    <div className="bg-blue-50 p-4 print:p-1 border-l-4 border-blue-500 rounded-r">
                      <p className="text-[11px] print:text-[8px] leading-relaxed">
                        <strong className="text-blue-700">Note:</strong> The maximum leakage radiation from the X-ray tube housing and collimator, measured at a distance of 1 meter from the focus, averaged over an area of 100 cm², shall not exceed 1.0 mGy in one hour when the tube is operated at its maximum rated continuous filament current at the maximum rated tube potential.
                      </p>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </ReportPage>

        {/* DETAILED TEST RESULTS (PART 4) - Tests 7, 8, 9 */}
        <ReportPage>
          <div className="report-pdf-last-main" style={{ width: "100%", flex: 1 }}>
            {/* 7. High Contrast Resolution */}
            {testData.highContrastResolution && (
              <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>7. High Contrast Resolution</h3>
                <div className="overflow-x-auto mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                  <table className="w-full border-2 border-black text-sm print:text-[9px] compact-table" style={{ fontSize: '11px', tableLayout: 'fixed', borderCollapse: 'collapse', borderSpacing: '0' }}>
                    <tbody>
                      <tr className="bg-blue-50" style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                        <td className="border border-black p-2 print:p-1 text-left font-medium" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'left' }}>Bar strips resolved on the monitor</td>
                        <td className="border border-black p-2 print:p-1 text-center font-bold" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{safeVal(testData.highContrastResolution.measuredLpPerMm || "-")} lp/mm</td>
                      </tr>
                      <tr style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                        <td className="border border-black p-2 print:p-1 text-left font-medium" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'left' }}>Recommended performance standard</td>
                        <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{safeVal(testData.highContrastResolution.recommendedStandard || "1.50")} lp/mm pattern must be resolved</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 8. Low Contrast Resolution */}
            {testData.lowContrastResolution && (
              <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>8. Low Contrast Resolution</h3>
                <div className="overflow-x-auto mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                  <table className="w-full border-2 border-black text-sm print:text-[9px] compact-table" style={{ fontSize: '11px', tableLayout: 'fixed', borderCollapse: 'collapse', borderSpacing: '0' }}>
                    <tbody>
                      <tr className="bg-blue-50" style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                        <td className="border border-black p-2 print:p-1 text-left font-medium" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'left' }}>Diameter of the smallest size hole clearly resolved on the monitor</td>
                        <td className="border border-black p-2 print:p-1 text-center font-bold" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{safeVal(testData.lowContrastResolution.smallestHoleSize || "-")} mm</td>
                      </tr>
                      <tr style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                        <td className="border border-black p-2 print:p-1 text-left font-medium" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'left' }}>Recommended performance standard</td>
                        <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{safeVal(testData.lowContrastResolution.recommendedStandard || "3.0")} mm hole pattern must be resolved</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            {/* 9. Exposure Rate at Table Top */}
            {testData.exposureRateTableTop && (
              <div className="mb-8 print:mb-2 print:break-inside-avoid test-section" style={{ marginBottom: '8px' }}>
                <h3 className="text-xl font-bold mb-6 print:mb-1 print:text-sm" style={{ marginBottom: '4px', fontSize: '12px' }}>9. Exposure Rate at Table Top</h3>
                {testData.exposureRateTableTop.rows?.length > 0 && (
                  <div className="overflow-x-auto mb-6 print:mb-1" style={{ marginBottom: '4px' }}>
                    <table className="w-full border-2 border-black text-sm print:text-[9px] compact-table" style={{ fontSize: '11px', tableLayout: 'fixed', borderCollapse: 'collapse', borderSpacing: '0' }}>
                      <thead className="bg-gray-100">
                        <tr>
                          <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Distance (cm)</th>
                          <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Applied kV</th>
                          <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Applied mA</th>
                          <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Exposure (mGy/min)</th>
                          <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Mode</th>
                          <th className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>Result</th>
                        </tr>
                      </thead>
                      <tbody>
                        {testData.exposureRateTableTop.rows.map((row: any, i: number) => {
                          const aecTol = parseFloat(testData.exposureRateTableTop.aecTolerance || "10") || 0;
                          const nonAecTol = parseFloat(testData.exposureRateTableTop.nonAecTolerance || "5") || 0;
                          const exp = parseFloat(row.exposure);
                          let result = row.result;
                          if (result === undefined || result === null || result === "") {
                            if (!isNaN(exp) && row.remark) {
                              const pass = (row.remark === "AEC Mode" && exp <= aecTol) || (row.remark === "Manual Mode" && exp <= nonAecTol);
                              result = pass ? "PASS" : "FAIL";
                            } else result = "-";
                          }
                          return (
                            <tr key={i} className="text-center" style={{ height: 'auto', minHeight: '0', lineHeight: '1.0', padding: '0', margin: '0' }}>
                              <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.distance || "-"}</td>
                              <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.appliedKv || "-"}</td>
                              <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.appliedMa || "-"}</td>
                              <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.exposure || "-"}</td>
                              <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>{row.remark || "-"}</td>
                              <td className="border border-black p-2 print:p-1 text-center" style={{ padding: '0px 1px', fontSize: '11px', lineHeight: '1.0', minHeight: '0', height: 'auto', borderColor: '#000000', textAlign: 'center' }}>
                                <span className={result === "PASS" || result === "Pass" ? "text-green-600 font-semibold" : result === "FAIL" || result === "Fail" ? "text-red-600 font-semibold" : ""}>
                                  {result || "-"}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                <div style={{ marginTop: '4px', fontSize: '11px' }}>
                  <p style={{ margin: '2px 0' }}><strong>Acceptance Criteria:</strong></p>
                  <p style={{ margin: '2px 0' }}>Max Exposure (Manual Mode): ≤ {testData.exposureRateTableTop.nonAecTolerance || "5"} cGy/Min</p>
                  <p style={{ margin: '2px 0' }}>Max Exposure (AEC Mode): ≤ {testData.exposureRateTableTop.aecTolerance || "10"} cGy/Min</p>
                  <p style={{ margin: '2px 0' }}>Min. Focus to Tabletop Distance: {testData.exposureRateTableTop.minFocusDistance || "30"} cm</p>
                </div>
              </div>
            )}

            {/* No data fallback */}
            {Object.values(testData).every(v => !v) && (
              <p className="text-center text-xl text-gray-500 mt-32 print:mt-8 print:text-sm">
                No detailed test results available for this report.
              </p>
            )}
          </div>
        </ReportPage>

        <ReportPage isLast>
          <div className="report-pdf-last-main" style={{ width: "100%", flex: 1, display: "flex", flexDirection: "column" }}>
            <ReportPdfPageDeclaration
              qaTestDate={formatDate(report.testDate || "")}
              customerCity={placeValue}
              engineerId={report.engineerId}
              engineerName={report.engineerNameRPId}
              rpId={report.rpId}
              reportStatus={report.reportStatus}
              authorizedSignatoryName={report.authorizedSignatoryName}
              authorizedSignatorySignature={report.authorizedSignatorySignature}
            />
          </div>
        </ReportPage>

        <style>{`
        .fixed-report-pdf {
          font-family: "Times New Roman", Times, serif;
          color: #000;
          font-size: 11px;
          line-height: 1.3;
        }
        .fixed-report-pdf h1,
        .fixed-report-pdf h2,
        .fixed-report-pdf h3,
        .fixed-report-pdf h4 {
          font-family: "Times New Roman", Times, serif;
          font-weight: 700;
          color: #000;
        }
        .fixed-report-pdf table {
          border-collapse: collapse !important;
          border-spacing: 0 !important;
          border-width: 0.1px !important;
          border-style: solid !important;
          border-color: #666 !important;
          text-align: center !important;
          width: 100%;
        }
        .fixed-report-pdf td,
        .fixed-report-pdf th {
          border-width: 0.1px !important;
          border-style: solid !important;
          border-color: #666 !important;
          box-sizing: border-box !important;
          vertical-align: middle !important;
          text-align: center !important;
          padding-top: 8px !important;
          padding-bottom: 8px !important;
          padding-left: 2px !important;
          padding-right: 2px !important;
          line-height: 1.1 !important;
          vertical-align: middle !important;
        }

        /* PDF-ONLY ADJUSTMENTS: html2canvas tends to sink text, so we push it up in the PDF */
        .is-generating-pdf td,
        .is-generating-pdf th {
          padding-top: 4px !important;
          padding-bottom: 12px !important;
        }
        .fixed-report-pdf .report-pdf-page-shell,
        .fixed-report-pdf .report-pdf-last-page-shell {
          display: flex !important;
          flex-direction: column !important;
          min-height: 297mm !important;
          height: auto !important;
          box-sizing: border-box !important;
          background: white !important;
        }
        .fixed-report-pdf .report-pdf-last-main {
          flex: 1 1 auto !important;
        }
        @media print {
          body { -webkit-print-color-adjust: exact; margin: 0; padding: 0; }
          @page { margin: 0; size: A4; }
          .fixed-report-pdf { width: 210mm; margin: 0 auto; }
          .fixed-report-pdf .report-pdf-page-shell,
          .fixed-report-pdf .report-pdf-last-page-shell {
            margin: 0 !important;
            box-shadow: none !important;
            page-break-after: always !important;
          }
        }
      `}</style>
      </div>
    </>
  );
};

export default ViewServiceReportOArm;

