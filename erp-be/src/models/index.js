'use strict';

import sequelize from '../config/database.js';
import Role from './Role.js';
import Permission from './Permission.js';
import User from './User.js';
import Student from './Student.js';
import Teacher from './Teacher.js';
import TeacherAttendance from './TeacherAttendance.js';
import SalarySlip from './SalarySlip.js';
import Department from './Department.js';
import Classroom from './Classroom.js';
import ClassroomStudent from './ClassroomStudent.js';
import ClassroomSubject from './ClassroomSubject.js';
import ClassroomPeriod from './ClassroomPeriod.js';
import Timetable from './Timetable.js';
import Subject from './Subject.js';
import Homework from './Homework.js';
import HomeworkSubmission from './HomeworkSubmission.js';
import CalendarEvent from './CalendarEvent.js';
import EventType from './EventType.js';
import StudentAttendance from './StudentAttendance.js';
import PermissionAuditLogInit from './PermissionAuditLog.js';
import ExamSchedule from './ExamSchedule.js';
import Exam from './Exam.js';
import ExamResult from './ExamResult.js';
import AdmissionForm from './AdmissionForm.js';
import AdmissionApplication from './AdmissionApplication.js';
import SchoolConfig from './SchoolConfig.js';
import BuildingBlock from './BuildingBlock.js';
import ClassroomRoom from './ClassroomRoom.js';
import TestExamConfig from './TestExamConfig.js';
import AcademicClass from './AcademicClass.js';
import TimetableSubstitute from './TimetableSubstitute.js';
import PromotionRule from './PromotionRule.js';
import PromotionLog from './PromotionLog.js';
import StudentAcademicHistory from './StudentAcademicHistory.js';
import AcademicYear from './AcademicYear.js';
import LeaveType from './LeaveType.js';
import TeacherLeaveBalance from './TeacherLeaveBalance.js';
import TeacherLeaveRequest from './TeacherLeaveRequest.js';
import LeaveRule from './LeaveRule.js';
import TeacherLeaveAccrual from './TeacherLeaveAccrual.js';
import StudentLeaveRequest from './StudentLeaveRequest.js';
import ClassroomRemark from './ClassroomRemark.js';
import DocumentTemplate from './DocumentTemplate.js';
import IssuedDocument from './IssuedDocument.js';
import FeeHead from './FeeHead.js';
import FeeStructure from './FeeStructure.js';
import FeeStructureItem from './FeeStructureItem.js';
import FeeStructureDiscount from './FeeStructureDiscount.js';
import StudentInvoice from './StudentInvoice.js';
import StudentInvoiceItem from './StudentInvoiceItem.js';
import StudentInvoiceInstallment from './StudentInvoiceInstallment.js';
import FeePayment from './FeePayment.js';
import FeePaymentReversal from './FeePaymentReversal.js';
import FeeRefund from './FeeRefund.js';
import FeeReminderLog from './FeeReminderLog.js';
import { Vehicle, TransportRoute } from './Transport.js';
import { HostelBlock, HostelRoom } from './Hostel.js';
import { InventoryItem, ExpenseVoucher } from './InventoryExpense.js';
import { Book, BookIssue } from './Library.js';
import StudentProfileCorrectionRequest from './StudentProfileCorrectionRequest.js';
import AdmissionLink from './AdmissionLink.js';
import StudentConcession from './StudentConcession.js';
import SystemAuditLog from './SystemAuditLog.js';
import NotificationJob from './NotificationJob.js';
import SalaryRevision from './SalaryRevision.js';
import StudentSibling from './StudentSibling.js';
import ParentStudent from './ParentStudent.js';
import CoScholasticAssessment from './CoScholasticAssessment.js';

const PermissionAuditLog = PermissionAuditLogInit(sequelize);

// ─── Role ↔ Permission ────────────────────────────────────────────────────────
Role.belongsToMany(Permission, { through: 'role_permissions', foreignKey: 'role_id', otherKey: 'permission_id', timestamps: false });
Permission.belongsToMany(Role, { through: 'role_permissions', foreignKey: 'permission_id', otherKey: 'role_id', timestamps: false });

// ─── User ↔ Role ──────────────────────────────────────────────────────────────
User.belongsToMany(Role, { through: 'user_roles', foreignKey: 'user_id', otherKey: 'role_id', timestamps: false });
Role.belongsToMany(User, { through: 'user_roles', foreignKey: 'role_id', otherKey: 'user_id', timestamps: false });

// ─── User ↔ Student (1:1) ─────────────────────────────────────────────────────
User.hasOne(Student, { foreignKey: { name: 'userId', type: sequelize.Sequelize.UUID, allowNull: false }, as: 'studentProfile', onDelete: 'CASCADE', onUpdate: 'CASCADE' });
Student.belongsTo(User, { foreignKey: { name: 'userId', type: sequelize.Sequelize.UUID, allowNull: false }, as: 'account' });

// ─── Classroom ↔ Teacher (classTeacher) ──────────────────────────────────────
Classroom.belongsTo(Teacher, { foreignKey: 'classTeacherId', as: 'classTeacher' });
Teacher.hasMany(Classroom, { foreignKey: 'classTeacherId', as: 'classrooms' });

// ─── Classroom ↔ Student (Many-to-Many via ClassroomStudent) ───────────────
Classroom.belongsToMany(Student, { through: ClassroomStudent, foreignKey: 'classroomId', otherKey: 'studentId', as: 'students' });
Student.belongsToMany(Classroom, { through: ClassroomStudent, foreignKey: 'studentId', otherKey: 'classroomId', as: 'classrooms' });

Classroom.hasMany(ClassroomStudent, { foreignKey: 'classroomId', as: 'enrollments' });
ClassroomStudent.belongsTo(Classroom, { foreignKey: 'classroomId', as: 'classroom' });

Student.hasMany(ClassroomStudent, { foreignKey: 'studentId', as: 'classroomEnrollments' });
ClassroomStudent.belongsTo(Student, { foreignKey: 'studentId', as: 'student' });

// ─── User ↔ Teacher (1:1) ─────────────────────────────────────────────────────
User.hasOne(Teacher, { foreignKey: { name: 'userId', type: sequelize.Sequelize.UUID, allowNull: false }, as: 'teacherProfile', onDelete: 'CASCADE', onUpdate: 'CASCADE' });
Teacher.belongsTo(User, { foreignKey: { name: 'userId', type: sequelize.Sequelize.UUID, allowNull: false }, as: 'account' });

// ─── Teacher ↔ TeacherAttendance (1:many) ────────────────────────────────────
Teacher.hasMany(TeacherAttendance, { foreignKey: 'teacherId', as: 'attendance', onDelete: 'CASCADE' });
TeacherAttendance.belongsTo(Teacher, { foreignKey: 'teacherId', as: 'teacher' });

// ─── Teacher ↔ SalarySlip (1:many) ───────────────────────────────────────────
Teacher.hasMany(SalarySlip, { foreignKey: 'teacherId', as: 'salarySlips', onDelete: 'CASCADE' });

// ─── Classroom ↔ ClassroomSubject (1:many) ───────────────────────────────────
Classroom.hasMany(ClassroomSubject, { foreignKey: 'classroomId', as: 'subjects', onDelete: 'CASCADE' });
ClassroomSubject.belongsTo(Classroom, { foreignKey: 'classroomId', as: 'classroom' });
ClassroomSubject.belongsTo(Teacher, { foreignKey: 'teacherId', as: 'teacher' });
Teacher.hasMany(ClassroomSubject, { foreignKey: 'teacherId', as: 'assignedSubjects' });

// ─── ClassroomSubject ↔ Timetable (1:many) ───────────────────────────────────
ClassroomSubject.hasMany(Timetable, { foreignKey: 'classroomSubjectId', as: 'schedule', onDelete: 'CASCADE' });
Timetable.belongsTo(ClassroomSubject, { foreignKey: 'classroomSubjectId', as: 'classroomSubject' });

// ─── Subject ↔ ClassroomSubject (1:many) ─────────────────────────────────────
Subject.hasMany(ClassroomSubject, { foreignKey: 'subjectId', as: 'classroomSubjects' });
ClassroomSubject.belongsTo(Subject, { foreignKey: 'subjectId', as: 'subject' });

// ─── Homework ↔ Classroom / Subject / Teacher ──────────────────────────────────
Classroom.hasMany(Homework, { foreignKey: 'classroomId', as: 'homeworks', onDelete: 'CASCADE' });
Homework.belongsTo(Classroom, { foreignKey: 'classroomId', as: 'classroom' });

Subject.hasMany(Homework, { foreignKey: 'subjectId', as: 'homeworks', onDelete: 'CASCADE' });
Homework.belongsTo(Subject, { foreignKey: 'subjectId', as: 'subject' });

Teacher.hasMany(Homework, { foreignKey: 'teacherId', as: 'homeworks', onDelete: 'CASCADE' });
Homework.belongsTo(Teacher, { foreignKey: 'teacherId', as: 'teacher' });

// ─── Homework ↔ HomeworkSubmission ───────────────────────────────────────────
Homework.hasMany(HomeworkSubmission, { foreignKey: 'homeworkId', as: 'submissions', onDelete: 'CASCADE' });
HomeworkSubmission.belongsTo(Homework, { foreignKey: 'homeworkId', as: 'homework' });

Student.hasMany(HomeworkSubmission, { foreignKey: 'studentId', as: 'homeworkSubmissions', onDelete: 'CASCADE' });
HomeworkSubmission.belongsTo(Student, { foreignKey: 'studentId', as: 'student' });

// ─── CalendarEvent ↔ User / Classroom ────────────────────────────────────────
CalendarEvent.belongsTo(User, { foreignKey: 'created_by', as: 'creator' });
User.hasMany(CalendarEvent, { foreignKey: 'created_by', as: 'createdEvents' });

CalendarEvent.belongsTo(Classroom, { foreignKey: 'target_class_id', as: 'targetClass' });
Classroom.hasMany(CalendarEvent, { foreignKey: 'target_class_id', as: 'events' });

// ─── StudentAttendance Associations ──────────────────────────────────────
StudentAttendance.belongsTo(Student, { foreignKey: 'student_id', as: 'student' });
Student.hasMany(StudentAttendance, { foreignKey: 'student_id', as: 'attendanceRecords' });

StudentAttendance.belongsTo(Classroom, { foreignKey: 'classroom_id', as: 'classroom' });
Classroom.hasMany(StudentAttendance, { foreignKey: 'classroom_id', as: 'attendanceRecords' });

StudentAttendance.belongsTo(Teacher, { foreignKey: 'teacher_id', as: 'teacher' });
Teacher.hasMany(StudentAttendance, { foreignKey: 'teacher_id', as: 'markedAttendance' });

StudentAttendance.belongsTo(Subject, { foreignKey: 'subject_id', as: 'subject' });
Subject.hasMany(StudentAttendance, { foreignKey: 'subject_id', as: 'attendanceRecords' });

// ─── PermissionAuditLog ↔ User ─────────────────────────────────────────────
PermissionAuditLog.belongsTo(User, { foreignKey: 'target_user_id', as: 'TargetUser' });
User.hasMany(PermissionAuditLog, { foreignKey: 'target_user_id', as: 'permissionAuditsReceived' });
PermissionAuditLog.belongsTo(User, { foreignKey: 'changed_by', as: 'AdminUser' });
User.hasMany(PermissionAuditLog, { foreignKey: 'changed_by', as: 'permissionAuditsPerformed' });

// ─── TimetableSubstitute Associations ─────────────────────────────────────────
Timetable.hasMany(TimetableSubstitute, { foreignKey: 'timetableId', as: 'substitutes', onDelete: 'CASCADE' });
TimetableSubstitute.belongsTo(Timetable, { foreignKey: 'timetableId', as: 'slot' });
Classroom.hasMany(TimetableSubstitute, { foreignKey: 'classroomId', as: 'substitutes', onDelete: 'CASCADE' });
TimetableSubstitute.belongsTo(Classroom, { foreignKey: 'classroomId', as: 'classroom' });
Teacher.hasMany(TimetableSubstitute, { foreignKey: 'substituteTeacherId', as: 'proxyDuties', onDelete: 'CASCADE' });
TimetableSubstitute.belongsTo(Teacher, { foreignKey: 'substituteTeacherId', as: 'substituteTeacher' });
TimetableSubstitute.belongsTo(Teacher, { foreignKey: 'originalTeacherId', as: 'originalTeacher' });



// ─── StudentLeaveRequest Associations ───────────────────────────────────────
Student.hasMany(StudentLeaveRequest, { foreignKey: 'student_id', as: 'leaveRequests', onDelete: 'CASCADE' });
StudentLeaveRequest.belongsTo(Student, { foreignKey: 'student_id', as: 'student' });

Classroom.hasMany(StudentLeaveRequest, { foreignKey: 'classroom_id', as: 'studentLeaveRequests', onDelete: 'CASCADE' });
StudentLeaveRequest.belongsTo(Classroom, { foreignKey: 'classroom_id', as: 'classroom' });

Department.hasMany(StudentLeaveRequest, { foreignKey: 'department_id', as: 'studentLeaveRequests', onDelete: 'SET NULL' });
StudentLeaveRequest.belongsTo(Department, { foreignKey: 'department_id', as: 'department' });

AcademicYear.hasMany(StudentLeaveRequest, { foreignKey: 'academic_year_id', as: 'studentLeaveRequests', onDelete: 'RESTRICT' });
StudentLeaveRequest.belongsTo(AcademicYear, { foreignKey: 'academic_year_id', as: 'academicYear' });

StudentLeaveRequest.belongsTo(User, { foreignKey: 'decided_by_user_id', as: 'decider' });
User.hasMany(StudentLeaveRequest, { foreignKey: 'decided_by_user_id', as: 'decidedStudentLeaves' });

// ─── StudentAcademicHistory associations ──────────────────────────────────────
StudentAcademicHistory.belongsTo(Student, { foreignKey: 'student_id', as: 'student' });
Student.hasMany(StudentAcademicHistory, { foreignKey: 'student_id', as: 'academicHistory' });

StudentAcademicHistory.belongsTo(Classroom, { foreignKey: 'classroom_id', as: 'classroom' });
StudentAcademicHistory.belongsTo(AcademicClass, { foreignKey: 'academic_class_id', as: 'academicClass' });

// ─── PromotionRule ↔ AcademicClass (1:many) ──────────────────────────────────
PromotionRule.belongsTo(AcademicClass, { foreignKey: 'academic_class_id', as: 'academicClass' });
AcademicClass.hasMany(PromotionRule, { foreignKey: 'academic_class_id', as: 'promotionRules' });

// ─── PromotionLog associations ────────────────────────────────────────────────
PromotionLog.belongsTo(Student, { foreignKey: 'student_id', as: 'student' });
PromotionLog.belongsTo(Classroom, { foreignKey: 'source_classroom_id', as: 'sourceClassroom' });
PromotionLog.belongsTo(Classroom, { foreignKey: 'target_classroom_id', as: 'targetClassroom' });
PromotionLog.belongsTo(PromotionRule, { foreignKey: 'rule_id', as: 'rule' });
PromotionLog.belongsTo(User, { foreignKey: 'promoted_by', as: 'promoter' });

// ─── AcademicClass ↔ Classroom (1:many) ──────────────────────────────────────
AcademicClass.hasMany(Classroom, { foreignKey: 'classId', as: 'sections', onDelete: 'CASCADE' });
Classroom.belongsTo(AcademicClass, { foreignKey: 'classId', as: 'academicClass' });

// ─── Department ↔ AcademicClass (1:many) ────────────────────────────────────
Department.hasMany(AcademicClass, { foreignKey: 'departmentId', as: 'academicClasses', onDelete: 'SET NULL' });
AcademicClass.belongsTo(Department, { foreignKey: 'departmentId', as: 'department' });

// ─── BuildingBlock ↔ ClassroomRoom (1:many) ──────────────────────────────────
BuildingBlock.hasMany(ClassroomRoom, { foreignKey: 'blockId', as: 'rooms', onDelete: 'CASCADE' });
ClassroomRoom.belongsTo(BuildingBlock, { foreignKey: 'blockId', as: 'block' });

// ─── Classroom ↔ BuildingBlock / ClassroomRoom / Department ──────────────────
Classroom.belongsTo(BuildingBlock, { foreignKey: 'blockId', as: 'buildingBlockRef' });
BuildingBlock.hasMany(Classroom, { foreignKey: 'blockId', as: 'classrooms' });

Classroom.belongsTo(ClassroomRoom, { foreignKey: 'roomId', as: 'room' });
ClassroomRoom.hasMany(Classroom, { foreignKey: 'roomId', as: 'classrooms' });

Classroom.belongsTo(Department, { foreignKey: 'departmentId', as: 'departmentRef' });
Department.hasMany(Classroom, { foreignKey: 'departmentId', as: 'classrooms' });

// ─── Department ↔ TestExamConfig (1:many) ────────────────────────────────────
Department.hasMany(TestExamConfig, { foreignKey: 'departmentId', as: 'testExamConfigs', onDelete: 'CASCADE' });
TestExamConfig.belongsTo(Department, { foreignKey: 'departmentId', as: 'department' });

// Homework <-> User (Creator)
User.hasMany(Homework, { foreignKey: 'createdById', as: 'createdHomeworks' });
Homework.belongsTo(User, { foreignKey: 'createdById', as: 'createdBy' });

// ─── Department ↔ Teacher (head / incharge) ───────────────────────────────────
Department.belongsTo(Teacher, { foreignKey: 'headId', as: 'head' });
Department.belongsTo(Teacher, { foreignKey: 'headId', as: 'incharge' });
Teacher.hasMany(Department, { foreignKey: 'headId', as: 'headedDepartments' });
Teacher.hasMany(Department, { foreignKey: 'headId', as: 'inchargeDepartments' });

// ─── ExamSchedule ↔ Classroom / AcademicYear ──────────────────────────────────
ExamSchedule.belongsTo(Classroom, { foreignKey: 'classroom_id', as: 'classroom' });
Classroom.hasMany(ExamSchedule, { foreignKey: 'classroom_id', as: 'examSchedules' });
ExamSchedule.belongsTo(AcademicYear, { foreignKey: 'academic_year_id', as: 'academicYear' });
AcademicYear.hasMany(ExamSchedule, { foreignKey: 'academic_year_id', as: 'examSchedules' });

// ─── Exam ↔ ExamSchedule ──────────────────────────────────────────────────────
Exam.belongsTo(ExamSchedule, { foreignKey: 'exam_schedule_id', as: 'examSchedule' });
ExamSchedule.hasMany(Exam, { foreignKey: 'exam_schedule_id', as: 'exams' });

// ─── Exam ↔ Classroom / Subject ───────────────────────────────────────────────
Exam.belongsTo(Classroom, { foreignKey: 'classroom_id', as: 'classroom' });
Classroom.hasMany(Exam, { foreignKey: 'classroom_id', as: 'exams' });

Exam.belongsTo(Subject, { foreignKey: 'subject_id', as: 'subject' });
Subject.hasMany(Exam, { foreignKey: 'subject_id', as: 'exams' });

// ─── ExamResult ↔ Exam / Student ──────────────────────────────────────────────
ExamResult.belongsTo(Exam, { foreignKey: 'exam_id', as: 'exam' });
Exam.hasMany(ExamResult, { foreignKey: 'exam_id', as: 'results' });

ExamResult.belongsTo(Student, { foreignKey: 'student_id', as: 'student' });
Student.hasMany(ExamResult, { foreignKey: 'student_id', as: 'examResults' });

// ─── SalarySlip ↔ Teacher ─────────────────────────────────────────────────────
SalarySlip.belongsTo(Teacher, { foreignKey: 'teacherId', as: 'teacher' });
// Teacher.hasMany(SalarySlip) is already defined above

// ─── ClassroomPeriod ↔ Classroom ──────────────────────────────────────────────
ClassroomPeriod.belongsTo(Classroom, { foreignKey: 'classroom_id', as: 'classroom' });
Classroom.hasMany(ClassroomPeriod, { foreignKey: 'classroom_id', as: 'periods' });

// ─── Classroom Monitors (Student) ─────────────────────────────────────────────
Classroom.belongsTo(Student, { foreignKey: 'monitor_male_id', as: 'maleMonitor' });
Classroom.belongsTo(Student, { foreignKey: 'monitor_female_id', as: 'femaleMonitor' });

// ─── AdmissionForm ↔ Classroom ───────────────────────────────────────────────
AdmissionForm.belongsTo(Classroom, { foreignKey: 'classroomId', as: 'classroom' });
Classroom.hasMany(AdmissionForm, { foreignKey: 'classroomId', as: 'admissionForms' });

// ─── AdmissionApplication ↔ AdmissionForm ────────────────────────────────────
AdmissionApplication.belongsTo(AdmissionForm, { foreignKey: 'formId', as: 'form' });
AdmissionForm.hasMany(AdmissionApplication, { foreignKey: 'formId', as: 'applications' });

// ─── Teacher Leave Management Associations ──────────────────────────────────
// LeaveType ↔ TeacherLeaveBalance
LeaveType.hasMany(TeacherLeaveBalance, { foreignKey: 'leave_type_id', as: 'balances', onDelete: 'RESTRICT' });
TeacherLeaveBalance.belongsTo(LeaveType, { foreignKey: 'leave_type_id', as: 'leaveType' });

// Teacher ↔ TeacherLeaveBalance
Teacher.hasMany(TeacherLeaveBalance, { foreignKey: 'teacher_id', as: 'leaveBalances', onDelete: 'CASCADE' });
TeacherLeaveBalance.belongsTo(Teacher, { foreignKey: 'teacher_id', as: 'teacher' });

// AcademicYear ↔ TeacherLeaveBalance
AcademicYear.hasMany(TeacherLeaveBalance, { foreignKey: 'academic_year_id', as: 'teacherLeaveBalances', onDelete: 'RESTRICT' });
TeacherLeaveBalance.belongsTo(AcademicYear, { foreignKey: 'academic_year_id', as: 'academicYear' });

// Teacher ↔ TeacherLeaveRequest
Teacher.hasMany(TeacherLeaveRequest, { foreignKey: 'teacher_id', as: 'leaveRequests', onDelete: 'CASCADE' });
TeacherLeaveRequest.belongsTo(Teacher, { foreignKey: 'teacher_id', as: 'teacher' });

// LeaveType ↔ TeacherLeaveRequest
LeaveType.hasMany(TeacherLeaveRequest, { foreignKey: 'leave_type_id', as: 'requests', onDelete: 'RESTRICT' });
TeacherLeaveRequest.belongsTo(LeaveType, { foreignKey: 'leave_type_id', as: 'leaveType' });

// AcademicYear ↔ TeacherLeaveRequest
AcademicYear.hasMany(TeacherLeaveRequest, { foreignKey: 'academic_year_id', as: 'teacherLeaveRequests', onDelete: 'RESTRICT' });
TeacherLeaveRequest.belongsTo(AcademicYear, { foreignKey: 'academic_year_id', as: 'academicYear' });

// User (Decided By) ↔ TeacherLeaveRequest
TeacherLeaveRequest.belongsTo(User, { foreignKey: 'decided_by', as: 'decider' });
User.hasMany(TeacherLeaveRequest, { foreignKey: 'decided_by', as: 'decidedLeaveRequests' });

// ─── LeaveRule Associations ─────────────────────────────────────────────────
AcademicYear.hasMany(LeaveRule, { foreignKey: 'academic_year_id', as: 'leaveRules', onDelete: 'CASCADE' });
LeaveRule.belongsTo(AcademicYear, { foreignKey: 'academic_year_id', as: 'academicYear' });

LeaveRule.belongsTo(User, { foreignKey: 'created_by', as: 'creator' });
LeaveRule.belongsTo(User, { foreignKey: 'updated_by', as: 'updater' });

// ─── TeacherLeaveAccrual Associations ───────────────────────────────────────
Teacher.hasMany(TeacherLeaveAccrual, { foreignKey: 'teacher_id', as: 'leaveAccruals', onDelete: 'CASCADE' });
TeacherLeaveAccrual.belongsTo(Teacher, { foreignKey: 'teacher_id', as: 'teacher' });

LeaveType.hasMany(TeacherLeaveAccrual, { foreignKey: 'leave_type_id', as: 'monthlyAccruals', onDelete: 'CASCADE' });
TeacherLeaveAccrual.belongsTo(LeaveType, { foreignKey: 'leave_type_id', as: 'leaveType' });

AcademicYear.hasMany(TeacherLeaveAccrual, { foreignKey: 'academic_year_id', as: 'teacherLeaveAccruals', onDelete: 'CASCADE' });
TeacherLeaveAccrual.belongsTo(AcademicYear, { foreignKey: 'academic_year_id', as: 'academicYear' });

// ─── ClassroomRemark Associations ──────────────────────────────────────────
Classroom.hasMany(ClassroomRemark, { foreignKey: 'classroom_id', as: 'remarks', onDelete: 'CASCADE' });
ClassroomRemark.belongsTo(Classroom, { foreignKey: 'classroom_id', as: 'classroom' });

Student.hasMany(ClassroomRemark, { foreignKey: 'student_id', as: 'classroomRemarks', onDelete: 'CASCADE' });
ClassroomRemark.belongsTo(Student, { foreignKey: 'student_id', as: 'student' });

Teacher.hasMany(ClassroomRemark, { foreignKey: 'teacher_id', as: 'givenRemarks', onDelete: 'SET NULL' });
ClassroomRemark.belongsTo(Teacher, { foreignKey: 'teacher_id', as: 'teacher' });

User.hasMany(ClassroomRemark, { foreignKey: 'created_by_id', as: 'createdClassroomRemarks', onDelete: 'CASCADE' });
ClassroomRemark.belongsTo(User, { foreignKey: 'created_by_id', as: 'author' });

Homework.hasMany(ClassroomRemark, { foreignKey: 'homework_id', as: 'remarks', onDelete: 'SET NULL' });
ClassroomRemark.belongsTo(Homework, { foreignKey: 'homework_id', as: 'homework' });

// ─── DocumentTemplate & IssuedDocument Associations ─────────────────────
User.hasMany(DocumentTemplate, { foreignKey: 'created_by_id', as: 'createdDocumentTemplates', onDelete: 'SET NULL' });
DocumentTemplate.belongsTo(User, { foreignKey: 'created_by_id', as: 'creator' });
User.hasMany(DocumentTemplate, { foreignKey: 'updated_by_id', as: 'updatedDocumentTemplates', onDelete: 'SET NULL' });
DocumentTemplate.belongsTo(User, { foreignKey: 'updated_by_id', as: 'updater' });

DocumentTemplate.hasMany(IssuedDocument, { foreignKey: 'template_id', as: 'issuedDocuments', onDelete: 'SET NULL' });
IssuedDocument.belongsTo(DocumentTemplate, { foreignKey: 'template_id', as: 'template' });
User.hasMany(IssuedDocument, { foreignKey: 'issued_by_id', as: 'issuedDocuments', onDelete: 'RESTRICT' });
IssuedDocument.belongsTo(User, { foreignKey: 'issued_by_id', as: 'issuer' });

// ─── Fee Management Associations ───────────────────────────────────────────
FeeStructure.belongsTo(AcademicYear, { foreignKey: 'academicYearId', as: 'academicYear' });
AcademicYear.hasMany(FeeStructure, { foreignKey: 'academicYearId', as: 'feeStructures' });

FeeStructure.belongsTo(AcademicClass, { foreignKey: 'academicClassId', as: 'academicClass' });
AcademicClass.hasMany(FeeStructure, { foreignKey: 'academicClassId', as: 'feeStructures' });

FeeStructure.hasMany(FeeStructureItem, { foreignKey: 'feeStructureId', as: 'items', onDelete: 'CASCADE' });
FeeStructureItem.belongsTo(FeeStructure, { foreignKey: 'feeStructureId', as: 'structure' });

FeeStructureItem.belongsTo(FeeHead, { foreignKey: 'feeHeadId', as: 'feeHead' });
FeeHead.hasMany(FeeStructureItem, { foreignKey: 'feeHeadId', as: 'structureItems' });

FeeStructure.hasMany(FeeStructureDiscount, { foreignKey: 'feeStructureId', as: 'discounts', onDelete: 'CASCADE' });
FeeStructureDiscount.belongsTo(FeeStructure, { foreignKey: 'feeStructureId', as: 'structure' });

StudentInvoice.belongsTo(Student, { foreignKey: 'studentId', as: 'student' });
Student.hasMany(StudentInvoice, { foreignKey: 'studentId', as: 'invoices' });

StudentInvoice.belongsTo(Classroom, { foreignKey: 'classroomId', as: 'classroom' });
Classroom.hasMany(StudentInvoice, { foreignKey: 'classroomId', as: 'invoices' });

StudentInvoice.belongsTo(AcademicYear, { foreignKey: 'academicYearId', as: 'academicYear' });
StudentInvoice.belongsTo(FeeStructure, { foreignKey: 'feeStructureId', as: 'feeStructure' });
StudentInvoice.belongsTo(User, { foreignKey: 'createdById', as: 'createdBy' });

StudentInvoice.hasMany(StudentInvoiceItem, { foreignKey: 'studentInvoiceId', as: 'items', onDelete: 'CASCADE' });
StudentInvoiceItem.belongsTo(StudentInvoice, { foreignKey: 'studentInvoiceId', as: 'invoice' });
StudentInvoiceItem.belongsTo(FeeHead, { foreignKey: 'feeHeadId', as: 'feeHead' });

StudentInvoice.hasMany(StudentInvoiceInstallment, { foreignKey: 'studentInvoiceId', as: 'installments', onDelete: 'CASCADE' });
StudentInvoiceInstallment.belongsTo(StudentInvoice, { foreignKey: 'studentInvoiceId', as: 'invoice' });
StudentInvoiceInstallment.belongsTo(User, { foreignKey: 'fineWaivedById', as: 'fineWaivedBy' });
StudentInvoiceInstallment.hasMany(FeeReminderLog, { foreignKey: 'installmentId', as: 'reminderLogs' });
FeeReminderLog.belongsTo(StudentInvoiceInstallment, { foreignKey: 'installmentId', as: 'installment' });

StudentInvoice.hasMany(FeePayment, { foreignKey: 'studentInvoiceId', as: 'payments', onDelete: 'CASCADE' });
FeePayment.belongsTo(StudentInvoice, { foreignKey: 'studentInvoiceId', as: 'invoice' });
FeePayment.belongsTo(Student, { foreignKey: 'studentId', as: 'student' });
FeePayment.belongsTo(User, { foreignKey: 'collectedById', as: 'collectedBy' });

FeePayment.hasOne(FeePaymentReversal, { foreignKey: 'paymentId', as: 'reversal' });
FeePaymentReversal.belongsTo(FeePayment, { foreignKey: 'paymentId', as: 'payment' });
FeePaymentReversal.belongsTo(User, { foreignKey: 'authorizedById', as: 'authorizedBy' });

FeeRefund.belongsTo(Student, { foreignKey: 'studentId', as: 'student' });
Student.hasMany(FeeRefund, { foreignKey: 'studentId', as: 'feeRefunds' });
FeeRefund.belongsTo(FeePayment, { foreignKey: 'paymentId', as: 'originalPayment' });
FeeRefund.belongsTo(User, { foreignKey: 'requestedById', as: 'requestedBy' });
FeeRefund.belongsTo(User, { foreignKey: 'approvedById', as: 'approvedBy' });

FeeReminderLog.belongsTo(Student, { foreignKey: 'studentId', as: 'student' });
Student.hasMany(FeeReminderLog, { foreignKey: 'studentId', as: 'feeReminders' });
FeeReminderLog.belongsTo(Classroom, { foreignKey: 'classroomId', as: 'classroom' });
FeeReminderLog.belongsTo(User, { foreignKey: 'sentById', as: 'sentBy' });

// ─── StudentProfileCorrectionRequest Associations ─────────────────────────────
Student.hasMany(StudentProfileCorrectionRequest, { foreignKey: 'studentId', as: 'correctionRequests', onDelete: 'CASCADE' });
StudentProfileCorrectionRequest.belongsTo(Student, { foreignKey: 'studentId', as: 'student' });
StudentProfileCorrectionRequest.belongsTo(User, { foreignKey: 'requestedByUserId', as: 'requestedBy' });
StudentProfileCorrectionRequest.belongsTo(User, { foreignKey: 'reviewedByUserId', as: 'reviewedBy' });
StudentProfileCorrectionRequest.belongsTo(AcademicYear, { foreignKey: 'academicYearId', as: 'academicYear' });

// ─── SalaryRevision Associations ──────────────────────────────────────────────
Teacher.hasMany(SalaryRevision, { foreignKey: 'teacherId', as: 'salaryRevisions', onDelete: 'CASCADE' });
SalaryRevision.belongsTo(Teacher, { foreignKey: 'teacherId', as: 'teacher' });
SalaryRevision.belongsTo(User, { foreignKey: 'revisedBy', as: 'reviser' });

// ─── StudentSibling Associations ──────────────────────────────────────────────
Student.hasMany(StudentSibling, { foreignKey: 'studentId', as: 'siblingLinks', onDelete: 'CASCADE' });
StudentSibling.belongsTo(Student, { foreignKey: 'studentId', as: 'student' });
StudentSibling.belongsTo(Student, { foreignKey: 'siblingId', as: 'sibling' });

// ─── ParentStudent Associations ───────────────────────────────────────────────
User.hasMany(ParentStudent, { foreignKey: 'parentUserId', as: 'parentChildren', onDelete: 'CASCADE' });
ParentStudent.belongsTo(User, { foreignKey: 'parentUserId', as: 'parentUser' });
Student.hasMany(ParentStudent, { foreignKey: 'studentId', as: 'parentLinks', onDelete: 'CASCADE' });
ParentStudent.belongsTo(Student, { foreignKey: 'studentId', as: 'student' });

// ─── CoScholasticAssessment Associations ────────────────────────────────────
ExamSchedule.hasMany(CoScholasticAssessment, { foreignKey: 'examScheduleId', as: 'coScholasticAssessments', onDelete: 'CASCADE' });
CoScholasticAssessment.belongsTo(ExamSchedule, { foreignKey: 'examScheduleId', as: 'schedule' });
Student.hasMany(CoScholasticAssessment, { foreignKey: 'studentId', as: 'coScholasticAssessments', onDelete: 'CASCADE' });
CoScholasticAssessment.belongsTo(Student, { foreignKey: 'studentId', as: 'student' });

const db = {
    sequelize,
    Role,
    Permission,
    User,
    Student,
    Teacher,
    TeacherAttendance,
    SalarySlip,
    Department,
    Classroom,
    ClassroomStudent,
    ClassroomSubject,
    ClassroomPeriod,
    Timetable,
    Subject,
    Homework,
    HomeworkSubmission,
    CalendarEvent,
    EventType,
    StudentAttendance,
    PermissionAuditLog,
    ExamSchedule,
    Exam,
    ExamResult,
    AdmissionForm,
    AdmissionApplication,
    SchoolConfig,
    BuildingBlock,
    ClassroomRoom,
    TestExamConfig,
    AcademicClass,
    TimetableSubstitute,
    PromotionRule,
    PromotionLog,
    StudentAcademicHistory,
    AcademicYear,
    LeaveType,
    TeacherLeaveBalance,
    TeacherLeaveRequest,
    LeaveRule,
    TeacherLeaveAccrual,
    StudentLeaveRequest,
    ClassroomRemark,
    DocumentTemplate,
    IssuedDocument,
    FeeHead,
    FeeStructure,
    FeeStructureItem,
    FeeStructureDiscount,
    StudentInvoice,
    StudentInvoiceItem,
    StudentInvoiceInstallment,
    FeePayment,
    FeePaymentReversal,
    FeeRefund,
    FeeReminderLog,
    Vehicle,
    TransportRoute,
    HostelBlock,
    HostelRoom,
    InventoryItem,
    ExpenseVoucher,
    Book,
    BookIssue,
    StudentProfileCorrectionRequest,
    AdmissionLink,
    StudentConcession,
    SystemAuditLog,
    NotificationJob,
    SalaryRevision,
    StudentSibling,
    ParentStudent,
    CoScholasticAssessment,
};

export default db;
export {
    sequelize,
    Role,
    Permission,
    User,
    Student,
    Teacher,
    TeacherAttendance,
    SalarySlip,
    Department,
    Classroom,
    ClassroomStudent,
    ClassroomSubject,
    ClassroomPeriod,
    Timetable,
    Subject,
    Homework,
    HomeworkSubmission,
    CalendarEvent,
    EventType,
    StudentAttendance,
    PermissionAuditLog,
    ExamSchedule,
    Exam,
    ExamResult,
    AdmissionForm,
    AdmissionApplication,
    SchoolConfig,
    BuildingBlock,
    ClassroomRoom,
    TestExamConfig,
    AcademicClass,
    TimetableSubstitute,
    PromotionRule,
    PromotionLog,
    StudentAcademicHistory,
    AcademicYear,
    LeaveType,
    TeacherLeaveBalance,
    TeacherLeaveRequest,
    LeaveRule,
    TeacherLeaveAccrual,
    StudentLeaveRequest,
    ClassroomRemark,
    DocumentTemplate,
    IssuedDocument,
    FeeHead,
    FeeStructure,
    FeeStructureItem,
    FeeStructureDiscount,
    StudentInvoice,
    StudentInvoiceItem,
    StudentInvoiceInstallment,
    FeePayment,
    FeePaymentReversal,
    FeeRefund,
    FeeReminderLog,
    Vehicle,
    TransportRoute,
    HostelBlock,
    HostelRoom,
    InventoryItem,
    ExpenseVoucher,
    Book,
    BookIssue,
    StudentProfileCorrectionRequest,
    AdmissionLink,
    StudentConcession,
    SystemAuditLog,
    NotificationJob,
    SalaryRevision,
    StudentSibling,
    ParentStudent,
    CoScholasticAssessment,
};
