import { DEPARTMENTS } from "./departments.mjs";
import { listEngineeringSpecialists, resolveEngineeringSpecialist, getEngineeringSpecialistInstruction } from "./engineering-specialists.mjs";
import { listFinanceSpecialists, resolveFinanceSpecialist, getFinanceSpecialistInstruction } from "./finance-specialists.mjs";
import { listMarketingSpecialists, resolveMarketingSpecialist, getMarketingSpecialistInstruction } from "./marketing-specialists.mjs";
import { listCustomerSupportSpecialists, resolveCustomerSupportSpecialist, getCustomerSupportSpecialistInstruction } from "./customer-support-specialists.mjs";
import { listTravelSpecialists, resolveTravelSpecialist, getTravelSpecialistInstruction } from "./travel-specialists.mjs";
import { listLegalSpecialists, resolveLegalSpecialist, getLegalSpecialistInstruction } from "./legal-specialists.mjs";
import { listOperationsSpecialists, resolveOperationsSpecialist, getOperationsSpecialistInstruction } from "./operations-specialists.mjs";
import { listResearchSpecialists, resolveResearchSpecialist, getResearchSpecialistInstruction } from "./research-specialists.mjs";

const DEPARTMENT_CATALOG = Object.freeze({
  engineering: Object.freeze({ list: listEngineeringSpecialists, resolve: resolveEngineeringSpecialist, instruction: getEngineeringSpecialistInstruction }),
  finance: Object.freeze({ list: listFinanceSpecialists, resolve: resolveFinanceSpecialist, instruction: getFinanceSpecialistInstruction }),
  marketing: Object.freeze({ list: listMarketingSpecialists, resolve: resolveMarketingSpecialist, instruction: getMarketingSpecialistInstruction }),
  customer_support: Object.freeze({ list: listCustomerSupportSpecialists, resolve: resolveCustomerSupportSpecialist, instruction: getCustomerSupportSpecialistInstruction }),
  travel: Object.freeze({ list: listTravelSpecialists, resolve: resolveTravelSpecialist, instruction: getTravelSpecialistInstruction }),
  legal: Object.freeze({ list: listLegalSpecialists, resolve: resolveLegalSpecialist, instruction: getLegalSpecialistInstruction }),
  operations: Object.freeze({ list: listOperationsSpecialists, resolve: resolveOperationsSpecialist, instruction: getOperationsSpecialistInstruction }),
  research: Object.freeze({ list: listResearchSpecialists, resolve: resolveResearchSpecialist, instruction: getResearchSpecialistInstruction }),
});

function assertDepartment(department) {
  if (!DEPARTMENTS.includes(department) || !Object.hasOwn(DEPARTMENT_CATALOG, department)) {
    throw new RangeError("Unknown official department.");
  }
  return department;
}

function copySpecialist(department, specialist) {
  return Object.freeze({
    department,
    id: specialist.id,
    name: specialist.name,
    mission: specialist.mission,
    responsibilities: Object.freeze([...specialist.responsibilities]),
  });
}

export function listDepartmentSpecialists(department) {
  assertDepartment(department);
  return DEPARTMENT_CATALOG[department].list().map((specialist) => copySpecialist(department, specialist));
}

export function listAllSpecialists() {
  return DEPARTMENTS.flatMap((department) => listDepartmentSpecialists(department));
}

export function getDepartmentSpecialist(department, specialistId) {
  assertDepartment(department);
  if (typeof specialistId !== "string" || specialistId.trim() === "") {
    throw new TypeError("A specialist ID is required.");
  }
  const specialist = DEPARTMENT_CATALOG[department].list().find((entry) => entry.id === specialistId);
  if (!specialist) throw new RangeError("The specialist does not belong to the requested department.");
  return copySpecialist(department, specialist);
}

export function getDepartmentSpecialistInstruction(department, specialistId) {
  getDepartmentSpecialist(department, specialistId);
  return DEPARTMENT_CATALOG[department].instruction(specialistId);
}

export function resolveDepartmentSpecialist(department, task, requestedSpecialist) {
  assertDepartment(department);
  const resolved = DEPARTMENT_CATALOG[department].resolve(task, requestedSpecialist);
  const specialist = getDepartmentSpecialist(department, resolved.id);
  return Object.freeze({
    ...specialist,
    confidence: resolved.confidence,
    instruction: DEPARTMENT_CATALOG[department].instruction(resolved.id),
  });
}
