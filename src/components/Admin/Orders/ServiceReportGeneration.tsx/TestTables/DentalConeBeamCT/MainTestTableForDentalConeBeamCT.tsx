import {
  formatCoefficientOfLinearityMeasured,
  formatConsistencyOutputSpecified,
  getRadiationLeakageLevelParameterTitle,
  normalizePlusMinusSign,
  formatKvpAccuracyTolerance,
} from "../shared/mainTestTableDisplay";
// src/components/reports/TestTables/DentalConeBeamCT/MainTestTableForDentalConeBeamCT.tsx
import React from "react";
import { evaluateTotalFiltrationPassFail } from "../totalFiltrationPassFail";

interface MainTestTableProps {
  testData: any;
}

const MainTestTableForDentalConeBeamCT: React.FC<MainTestTableProps> = ({ testData }) => {
  const rows: any[] = [];
  let srNo = 1;
  const asDisplayNumber = (value: any): string | null => {
    if (value === undefined || value === null || value === "") return null;
    const n = typeof value === "number" ? value : parseFloat(String(value));
    return Number.isNaN(n) ? String(value).trim() || null : String(Number(n));
  };

  const addRowsForTest = (
    parameter: string,
    testRows: Array<{
      specified: string | number;
      measured: string | number;
      tolerance: string;
      remarks: "Pass" | "Fail";
    }>,
    toleranceRowSpan: boolean = false // Optional parameter to control tolerance rowSpan
  ) => {
    if (testRows.length === 0) return;

    // Get shared tolerance value if toleranceRowSpan is enabled
    const sharedTolerance = toleranceRowSpan ? testRows[0]?.tolerance : null;

    testRows.forEach((testRow, idx) => {
      rows.push({
        srNo: idx === 0 ? srNo++ : null, // Only first row gets serial number
        parameter: idx === 0 ? parameter : null, // Only first row gets parameter name
        rowSpan: idx === 0 ? testRows.length : 0, // First row spans all rows
        specified: testRow.specified,
        measured: testRow.measured,
        tolerance: toleranceRowSpan ? (idx === 0 ? sharedTolerance : null) : testRow.tolerance,
        toleranceRowSpan: toleranceRowSpan ? (idx === 0 ? testRows.length : 0) : 0,
        hasToleranceRowSpan: toleranceRowSpan, // Flag to track if this test uses tolerance rowSpan
        remarks: testRow.remarks,
        isFirstRow: idx === 0,
      });
    });
  };

  // 1. Accuracy of Irradiation Time
  if (testData.irradiationTime?.irradiationTimes && Array.isArray(testData.irradiationTime.irradiationTimes)) {
    const validRows = testData.irradiationTime.irradiationTimes.filter((row: any) => row.setTime || row.measuredTime);
    if (validRows.length > 0) {
      const toleranceOperator = testData.irradiationTime.tolerance?.operator || "<=";
      const toleranceValue = testData.irradiationTime.tolerance?.value || "10";
      const testRows = validRows.map((row: any) => {
        const setTime = parseFloat(row.setTime);
        const measuredTime = parseFloat(row.measuredTime);
        let error = "-";
        let isPass = false;

        if (!isNaN(setTime) && !isNaN(measuredTime) && setTime > 0) {
          error = Math.abs((measuredTime - setTime) / setTime * 100).toFixed(2);
          const errorVal = parseFloat(error);
          const tol = parseFloat(toleranceValue);

          if (toleranceOperator === "<=") {
            isPass = errorVal <= tol;
          } else if (toleranceOperator === "<") {
            isPass = errorVal < tol;
          } else if (toleranceOperator === ">=") {
            isPass = errorVal >= tol;
          } else if (toleranceOperator === ">") {
            isPass = errorVal > tol;
          } else if (toleranceOperator === "=") {
            isPass = Math.abs(errorVal - tol) < 0.01;
          }
        }

        return {
          specified: row.setTime || "-",
          measured: row.measuredTime || "-",
          tolerance: `${toleranceOperator} ${toleranceValue}%`,
          remarks: (isPass ? "Pass" : "Fail") as "Pass" | "Fail",
        };
      });
      addRowsForTest("Accuracy of Irradiation Time(sec)", testRows);
    }
  }

  // 2. Accuracy of Operating Potential (kVp Accuracy)
  if (testData.operatingPotential?.rows && Array.isArray(testData.operatingPotential.rows)) {
    const validRows = testData.operatingPotential.rows.filter((row: any) => row.appliedKvp || row.averageKvp);
    if (validRows.length > 0) {
      const toleranceSign = normalizePlusMinusSign(testData.operatingPotential.tolerance?.sign || testData.operatingPotential.toleranceSign);
      const toleranceValue = testData.operatingPotential.toleranceValue || "2.0";
      const testRows = validRows.map((row: any) => {
        let isPass = false;
        if (row.remarks === "PASS" || row.remarks === "Pass") {
          isPass = true;
        } else if (row.remarks === "FAIL" || row.remarks === "Fail") {
          isPass = false;
        } else {
          // Calculate Pass/Fail if remarks not available
          const appliedKvp = parseFloat(row.appliedKvp);
          const avgKvp = parseFloat(row.averageKvp);
          if (!isNaN(appliedKvp) && !isNaN(avgKvp) && appliedKvp > 0) {
            const deviation = Math.abs(((avgKvp - appliedKvp) / appliedKvp) * 100);
            const tol = parseFloat(toleranceValue);
            isPass = deviation <= tol;
          }
        }
        return {
          specified: row.appliedKvp || "-",
          measured: row.averageKvp || "-",
          tolerance: formatKvpAccuracyTolerance(toleranceSign, toleranceValue),
          remarks: (isPass ? "Pass" : "Fail") as "Pass" | "Fail",
        };
      });
      addRowsForTest("Accuracy of Operating Potential (kVp Accuracy)", testRows, true);
    }
  }
  // 6. Total Filtration Result (aligned with Radiography Fixed summary logic)
  const totalFiltrationData = testData.totalFiltration || testData.totalFilteration;
  const totalFiltrationResult = totalFiltrationData?.totalFiltration || totalFiltrationData;
  if (totalFiltrationResult) {
    const measuredStr =
      totalFiltrationResult.required ||
      totalFiltrationResult.measured ||
      totalFiltrationData?.required ||
      totalFiltrationData?.measured ||
      "-";
    const atKvp =
      totalFiltrationResult.atKvp ||
      totalFiltrationResult.kv ||
      totalFiltrationResult.kVp ||
      totalFiltrationData?.atKvp ||
      totalFiltrationData?.kv ||
      totalFiltrationData?.kVp ||
      "-";

    const ft = totalFiltrationData?.filtrationTolerance || {
      forKvGreaterThan70: "1.5",
      forKvBetween70And100: "2.0",
      forKvGreaterThan100: "2.5",
      kvThreshold1: "70",
      kvThreshold2: "100",
    };

    const { remark, requiredMmAl } = evaluateTotalFiltrationPassFail(atKvp, measuredStr, ft);
    const isPass = remark === "PASS";

    addRowsForTest("Total Filtration", [{
      specified: atKvp !== "-" ? `${atKvp} kVp` : "-",
      measured: measuredStr !== "-" ? `${measuredStr} mm Al` : "-",
      tolerance: !isNaN(requiredMmAl) ? `≥ ${requiredMmAl} mm Al` : "-",
      remarks: (isPass ? "Pass" : "Fail") as "Pass" | "Fail",
    }]);
  }


  const linearityMaLoading = testData.linearityOfMaLoading;
  const linearityMaRows = linearityMaLoading?.table2Rows || linearityMaLoading?.table2;

  if (linearityMaRows && Array.isArray(linearityMaRows)) {
    const validRows = linearityMaRows.filter((row: any) => row.ma || row.mA || row.col || row.measuredOutputs?.length);
    if (validRows.length > 0) {
      const table1 = Array.isArray(linearityMaLoading?.table1) ? linearityMaLoading?.table1?.[0] : linearityMaLoading?.table1;
      const hasTime = table1?.time !== undefined && table1?.time !== null && String(table1?.time).trim() !== "";
      const timeStr = hasTime ? String(table1?.time).trim() : '';
      const timeVal = parseFloat(timeStr);
      const hasValidTime = timeStr !== '' && !isNaN(timeVal) && timeVal > 0;
      const hasMasShape = validRows.some((row: any) => row.mAsRange || row.mAsApplied);
      
      // Use saved hasTimer preference from testData if available
      const savedHasTimer = testData.hasTimer;
      const isMaLinearity = savedHasTimer !== undefined && savedHasTimer !== null 
        ? savedHasTimer 
        : (hasValidTime && !hasMasShape);
      
      const linearityHeading = isMaLinearity
        ? "Linearity of mA Loading (Coefficient of Linearity)"
        : "Linearity of mAs Loading (Coefficient of Linearity)";

      const tolerance = linearityMaLoading.tolerance || "0.1";
      const toleranceOperator = linearityMaLoading.toleranceOperator || "<=";

      const getVal = (o: any): number => {
        if (o == null) return NaN;
        if (typeof o === "number") return o;
        if (typeof o === "string") return parseFloat(o);
        if (typeof o === "object" && "value" in o) return parseFloat(o.value);
        return NaN;
      };

      let colValue = linearityMaLoading.col || linearityMaLoading.coefficient || linearityMaLoading.colValue;
      const parsedStoredCol = parseFloat(String(colValue));
      if (!colValue || isNaN(parsedStoredCol)) {
        const xValues: number[] = [];
        validRows.forEach((row: any) => {
          const outputs = (row.measuredOutputs ?? []).map(getVal).filter((v: number) => !isNaN(v) && v > 0);
          const avg = outputs.length > 0 ? outputs.reduce((a: number, b: number) => a + b, 0) / outputs.length : null;
          const maVal = parseFloat(String(row.ma ?? row.mA ?? row.appliedCurrent ?? ""));
          if (avg !== null && !isNaN(maVal) && maVal > 0) {
            const xVal = avg / maVal;
            if (isFinite(xVal)) xValues.push(xVal);
          }
        });
        if (xValues.length > 0) {
          const xMax = Math.max(...xValues);
          const xMin = Math.min(...xValues);
          if (xMax + xMin > 0) colValue = Math.abs(xMax - xMin) / (xMax + xMin);
        }
      }

      const colRaw = parseFloat(String(colValue));
      const col = !isNaN(colRaw) && isFinite(colRaw) ? colRaw.toFixed(3) : "-";

      let isPass = linearityMaLoading.remarks === "Pass" || linearityMaLoading.remarks === "PASS";
      if (!isPass && col !== "-") {
        const c = parseFloat(col);
        const t = parseFloat(tolerance);
        if (toleranceOperator === "<=") isPass = c <= t;
        else if (toleranceOperator === "<") isPass = c < t;
        else if (toleranceOperator === ">=") isPass = c >= t;
        else if (toleranceOperator === ">") isPass = c > t;
      }

      const tableLevelKv =
        linearityMaLoading?.kv ??
        linearityMaLoading?.kV ??
        linearityMaLoading?.setKv ??
        linearityMaLoading?.setKV ??
        (Array.isArray(linearityMaLoading?.table1)
          ? linearityMaLoading?.table1?.[0]?.kv
          : linearityMaLoading?.table1?.kv);

      const firstRow = validRows[0] || {};
      const kvValue = asDisplayNumber(firstRow.kv ?? firstRow.kV ?? firstRow.setKV ?? firstRow.setKv ?? tableLevelKv);
      const testRows = [{
        specified: kvValue ? `at ${kvValue} kV` : "-",
        measured: formatCoefficientOfLinearityMeasured(col),
        tolerance: `${toleranceOperator} ${tolerance}`,
        remarks: (isPass ? "Pass" : "Fail") as "Pass" | "Fail",
      }];
      addRowsForTest(linearityHeading, testRows);
    }
  }
  // 3. Consistency of Radiation Output (CoV) - aligned with Radiography Fixed
  if (testData.outputConsistency?.outputRows && Array.isArray(testData.outputConsistency.outputRows)) {
    const validRows = testData.outputConsistency.outputRows.filter((row: any) =>
      row.kv || row.kV || row.kvp || row.cv || row.cov || (row.outputs && row.outputs.length > 0) || row.remark
    );
    if (validRows.length > 0) {
      const toleranceOperator = testData.outputConsistency.tolerance?.operator || "<=";
      const toleranceValue = testData.outputConsistency.tolerance?.value || "0.05";
      const getVal = (o: any): number => {
        if (o == null) return NaN;
        if (typeof o === "number") return o;
        if (typeof o === "string") return parseFloat(o);
        if (typeof o === "object" && "value" in o) return parseFloat(o.value);
        return NaN;
      };
      const tableLevelKv =
        testData.outputConsistency?.kv ??
        testData.outputConsistency?.kV ??
        testData.outputConsistency?.setKV ??
        testData.outputConsistency?.setKv;
      const tableLevelMa =
        testData.outputConsistency?.mA ??
        testData.outputConsistency?.ma ??
        testData.outputConsistency?.mas ??
        testData.outputConsistency?.tubeCurrent ??
        testData.outputConsistency?.setMA ??
        testData.outputConsistency?.setMa;

      const testRows = validRows.map((row: any) => {
        const outputs: number[] = (row.outputs ?? []).map(getVal).filter((n: number) => !isNaN(n) && n > 0);
        const avg = outputs.length > 0 ? outputs.reduce((a: number, b: number) => a + b, 0) / outputs.length : null;

        let cvValue = row.cv || row.cov;
        if (!cvValue && avg !== null && avg > 0) {
          const variance = outputs.reduce((s: number, v: number) => s + Math.pow(v - avg, 2), 0) / outputs.length;
          const cov = Math.sqrt(variance) / avg;
          if (isFinite(cov)) cvValue = cov;
        }

        const formattedCv = cvValue !== undefined && cvValue !== null && cvValue !== "" && cvValue !== "-"
          ? (typeof cvValue === "number" ? cvValue.toFixed(3) : parseFloat(String(cvValue)).toFixed(3))
          : "-";

        let isPass = row.remarks === "Pass" || row.remarks === "PASS";
        if (!isPass && formattedCv !== "-") {
          const cv = parseFloat(formattedCv);
          const tol = parseFloat(String(toleranceValue));
          if (toleranceOperator === "<=") isPass = cv <= tol;
          else if (toleranceOperator === "<") isPass = cv < tol;
          else if (toleranceOperator === ">=") isPass = cv >= tol;
          else if (toleranceOperator === ">") isPass = cv > tol;
        }

        const kvValue = asDisplayNumber(row.kv ?? row.kV ?? row.kvp ?? row.setKV ?? row.setKv ?? tableLevelKv);
        const maValue = asDisplayNumber(
          row.mA ??
          row.ma ??
          row.mas ??
          row.tubeCurrent ??
          row.setMA ??
          row.setMa ??
          tableLevelMa
        );
        const specifiedDisplay = kvValue && maValue
          ? formatConsistencyOutputSpecified(kvValue, maValue)
          : kvValue
            ? `at ${kvValue} kV`
            : "Varies";

        return {
          specified: specifiedDisplay,
          measured: formattedCv !== "-" ? ` ${formattedCv}` : "-",
          tolerance: `${toleranceOperator} ${toleranceValue}`,
          remarks: (isPass ? "Pass" : "Fail") as "Pass" | "Fail",
        };
      });
      addRowsForTest("Consistency of Radiation Output (CoV)", testRows, true);
    }
  }

  // 4. Linearity of mAs Loading


  // 5. Tube Housing Leakage — measured = mGy in one hour (same formula as generate page)
  {
    const rll = testData.radiationLeakage;
    const sourceRows = rll?.leakageRows || rll?.leakageMeasurements;
    if (rll && Array.isArray(sourceRows)) {
      const validRows = sourceRows.filter(
        (row: any) =>
          row.location ||
          row.left ||
          row.right ||
          row.top ||
          row.up ||
          row.down ||
          row.front ||
          row.back ||
          row.max ||
          row.result
      );
      if (validRows.length > 0) {
        const toleranceValue = rll.toleranceValue || rll.tolerance || "1";
        const toleranceOp = String(rll.toleranceOperator || "less than").trim().toLowerCase();
        const maValue =
          parseFloat(String(rll.ma ?? rll.settings?.[0]?.ma ?? rll.measurementSettings?.[0]?.ma ?? "")) || 0;
        const workloadValue = parseFloat(String(rll.workload ?? "")) || 0;

        const compareMgy = (mgy: number, tol: number) => {
          const scale = 10_000;
          const mi = Math.round(mgy * scale);
          const ti = Math.round(tol * scale);
          if (toleranceOp === ">" || toleranceOp === "greater than" || toleranceOp === "gt") return mi > ti;
          if (toleranceOp === "=" || toleranceOp === "==" || toleranceOp === "equals" || toleranceOp === "equal to")
            return mi === ti;
          return mi < ti;
        };

        const tolSymbol =
          toleranceOp === ">" || toleranceOp === "greater than" || toleranceOp === "gt"
            ? ">"
            : toleranceOp === "=" || toleranceOp === "==" || toleranceOp === "equals" || toleranceOp === "equal to"
              ? "="
              : "<";

        const testRows = validRows.map((row: any) => {
          const unit = row.unit || "mGy/h";
          const directionalValues = [row.left, row.right, row.top, row.up, row.down, row.front, row.back]
            .map((v: any) => parseFloat(v) || 0)
            .filter((n: number) => n > 0);
          const parsedMax = parseFloat(String(row.max ?? ""));
          const rowMax =
            !isNaN(parsedMax) && parsedMax > 0
              ? parsedMax
              : directionalValues.length > 0
                ? Math.max(...directionalValues)
                : 0;

          let measuredMGy = NaN;
          if (rowMax > 0 && maValue > 0 && workloadValue > 0) {
            const exposureLevelMR = unit === "mGy/h" || !unit ? rowMax * 114 : rowMax;
            measuredMGy = (workloadValue * exposureLevelMR) / (60 * maValue) / 114;
          } else if (row.result !== undefined && row.result !== null && row.result !== "" && row.result !== "-") {
            const resultMr = parseFloat(String(row.result));
            if (!isNaN(resultMr)) measuredMGy = resultMr / 114;
          }

          const measuredValue = !isNaN(measuredMGy) ? measuredMGy.toFixed(4) : "-";
          let isPass = row.remark === "Pass" || row.remark === "PASS";
          if (!isPass && row.remark !== "Fail" && row.remark !== "FAIL" && measuredValue !== "-") {
            isPass = compareMgy(parseFloat(measuredValue), parseFloat(String(toleranceValue)) || 1);
          }

          return {
            specified: row.location || "-",
            measured: measuredValue !== "-" ? `${measuredValue} mGy in one hour` : "-",
            tolerance: `${tolSymbol} ${toleranceValue} mGy in one hour`,
            remarks: (isPass ? "Pass" : "Fail") as "Pass" | "Fail",
          };
        });
        addRowsForTest(getRadiationLeakageLevelParameterTitle(validRows), testRows);
      }
    }
  }



  // 7. Radiation Protection Survey (aligned with Radiography Fixed)
  const radiationProtectionSurveyData = testData.radiationProtectionSurvey || testData.radiationSurvey;
  if (radiationProtectionSurveyData?.locations && Array.isArray(radiationProtectionSurveyData.locations)) {
    const validRows = radiationProtectionSurveyData.locations.filter((loc: any) => loc.location || loc.mRPerWeek);
    if (validRows.length > 0) {
      const testRows = validRows.map((loc: any) => {
        const mRPerWeek = loc.mRPerWeek || "-";
        const limit = loc.category === "worker" ? 40 : 2;
        const isPass = loc.result === "PASS" || (mRPerWeek !== "-" && parseFloat(mRPerWeek) <= limit);
        return {
          specified: loc.location || "-",
          measured: mRPerWeek !== "-" ? `${mRPerWeek} mR/week` : "-",
          tolerance: loc.category === "worker" ? "<= 40 mR/week" : "<= 2 mR/week",
          remarks: (isPass ? "Pass" : "Fail") as "Pass" | "Fail",
        };
      });
      addRowsForTest("Radiation Protection Survey", testRows);
    }
  }

  if (rows.length === 0) {
    return <div className="text-center text-gray-500 py-10">No test results available.</div>;
  }

  return (
    <div className="mt-4 print:mt-2 flex justify-center">
      <div className="w-full max-w-full">
        <h2 className="text-2xl font-bold text-center underline mb-4 print:mb-2 print:text-xl">
          SUMMARY OF QA TEST RESULTS
        </h2>

        <div className="overflow-x-auto print:overflow-visible print:max-w-none flex justify-center">
          <table className="w-full border-2 border-black text-xs print:text-[9px] print:min-w-full" style={{ width: 'auto' }}>
            <thead className="bg-gray-200">
              <tr>
                <th className="border border-black px-3 py-3 print:px-2 print:py-1.5 w-12 text-center print:text-[9px]">Sr. No.</th>
                <th className="border border-black px-4 py-3 print:px-2 print:py-1.5 text-left w-72 print:text-[9px]">Parameters Used</th>
                <th className="border border-black px-4 py-3 print:px-2 print:py-1.5 text-center w-32 print:text-[9px]">Specified Values</th>
                <th className="border border-black px-4 py-3 print:px-2 print:py-1.5 text-center w-32 print:text-[9px]">Measured Values</th>
                <th className="border border-black px-4 py-3 print:px-2 print:py-1.5 text-center w-40 print:text-[9px]">Tolerance</th>
                <th className="border border-black px-4 py-3 print:px-2 print:py-1.5 text-center bg-green-100 w-24 print:text-[9px]">Remarks</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                // Determine if we should render tolerance cell
                // Render tolerance if: 
                // 1. No rowSpan case (toleranceRowSpan === 0 and hasToleranceRowSpan is false), OR
                // 2. RowSpan case AND it's the first row
                const shouldRenderTolerance =
                  (!row.hasToleranceRowSpan && row.toleranceRowSpan === 0) ||
                  (row.hasToleranceRowSpan && row.isFirstRow);

                return (
                  <tr key={index}>
                    {row.isFirstRow && (
                      <td rowSpan={row.rowSpan} className="border border-black px-3 py-3 print:px-2 print:py-1.5 text-center font-bold bg-transparent print:bg-transparent print:text-[9px] print:leading-tight">
                        {row.srNo}
                      </td>
                    )}
                    {row.isFirstRow && (
                      <td rowSpan={row.rowSpan} className="border border-black px-4 py-3 print:px-2 print:py-1.5 text-left font-medium leading-tight print:leading-tight bg-transparent print:bg-transparent print:text-[9px]">
                        {row.parameter}
                      </td>
                    )}
                    <td className="border border-black px-4 py-3 print:px-2 print:py-1.5 text-center bg-transparent print:bg-transparent print:text-[9px] print:leading-tight">{row.specified}</td>
                    <td className="border border-black px-4 py-3 print:px-2 print:py-1.5 text-center font-semibold bg-transparent print:bg-transparent print:text-[9px] print:leading-tight">{row.measured}</td>
                    {shouldRenderTolerance && (
                      <td
                        {...(row.toleranceRowSpan > 0 ? { rowSpan: row.toleranceRowSpan } : {})}
                        className="border border-black px-4 py-3 print:px-2 print:py-1.5 text-center text-xs print:text-[9px] leading-tight print:leading-tight bg-transparent print:bg-transparent"
                      >
                        {row.tolerance}
                      </td>
                    )}
                    <td className={`border border-black px-4 py-3 print:px-2 print:py-1.5 text-center print:text-[9px] print:leading-tight ${row.remarks === "Pass" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
                      }`}>
                      {row.remarks}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default MainTestTableForDentalConeBeamCT;

