'use strict';

import db from '../models/index.js';
import ApiError from '../utils/ApiError.js';
import logger from '../utils/logger.js';

const {
    sequelize,
    FeeHead,
    FeeStructure,
    FeeStructureItem,
    FeeStructureDiscount,
    StudentInvoice,
    StudentInvoiceItem,
    AcademicYear,
    AcademicClass,
} = db;

/**
 * Modular Service: Fee Masters (Fee Heads & Fee Structure Templates)
 */
class FeeMasterService {
    async getFeeHeads({ isActive } = {}) {
        const where = {};
        if (typeof isActive === 'boolean') where.status = isActive ? 'ACTIVE' : 'INACTIVE';

        return FeeHead.findAll({
            where,
            order: [['name', 'ASC']],
        });
    }

    async createFeeHead(data) {
        let finalCode = data.code;
        if (!finalCode) {
            finalCode = data.name
                .toUpperCase()
                .replace(/[^A-Z0-9\s]/g, '')
                .trim()
                .replace(/\s+/g, '_')
                .slice(0, 20);

            const existingCode = await FeeHead.findOne({ where: { code: finalCode }, attributes: ['id'], raw: true });
            if (existingCode) {
                finalCode = `${finalCode.slice(0, 15)}_${Math.floor(100 + Math.random() * 900)}`;
            }
        } else {
            finalCode = finalCode.toUpperCase().trim();
            const existing = await FeeHead.findOne({ where: { code: finalCode }, attributes: ['id'], raw: true });
            if (existing) {
                throw new ApiError(409, `Fee Head with code '${finalCode}' already exists`);
            }
        }

        return FeeHead.create({
            ...data,
            code: finalCode,
        });
    }

    async updateFeeHead(id, data) {
        const feeHead = await FeeHead.findByPk(id);
        if (!feeHead) throw new ApiError(404, 'Fee Head not found');

        if (data.code && data.code.toUpperCase() !== feeHead.code) {
            const duplicate = await FeeHead.findOne({ where: { code: data.code.toUpperCase() }, attributes: ['id'], raw: true });
            if (duplicate) throw new ApiError(409, `Fee Head with code '${data.code}' already exists`);
        }

        return feeHead.update(data);
    }

    async deleteFeeHead(id) {
        const feeHead = await FeeHead.findByPk(id);
        if (!feeHead) throw new ApiError(404, 'Fee Head not found');

        const [linkedStructures, linkedInvoices] = await Promise.all([
            FeeStructureItem.count({ where: { feeHeadId: id } }),
            StudentInvoiceItem.count({ where: { feeHeadId: id } }),
        ]);

        if (linkedStructures > 0) {
            throw new ApiError(400, 'Cannot delete Fee Head linked to one or more Fee Structures. Deactivate it instead.');
        }
        if (linkedInvoices > 0) {
            throw new ApiError(400, 'Cannot delete Fee Head associated with historical invoices. Deactivate it instead.');
        }

        await feeHead.destroy();
        return { message: 'Fee Head removed successfully' };
    }

    async getFeeStructures({ academicYearId, academicClassId, status, isActive } = {}) {
        const where = {};
        if (academicYearId) where.academicYearId = academicYearId;
        if (academicClassId) where.academicClassId = academicClassId;
        if (status) where.status = status;
        if (typeof isActive === 'boolean') where.status = isActive ? 'ACTIVE' : 'INACTIVE';

        return FeeStructure.findAll({
            where,
            include: [
                { model: AcademicYear, as: 'academicYear', attributes: ['id', 'name', 'startDate', 'endDate', 'isCurrent'] },
                { model: AcademicClass, as: 'academicClass', attributes: ['id', 'name', 'code', 'orderIndex'] },
                {
                    model: FeeStructureItem,
                    as: 'items',
                    include: [{ model: FeeHead, as: 'feeHead', attributes: ['id', 'code', 'name', 'description'] }],
                },
                { model: FeeStructureDiscount, as: 'discounts' },
            ],
            order: [['createdAt', 'DESC']],
        });
    }

    async getFeeStructureById(id) {
        const structure = await FeeStructure.findByPk(id, {
            include: [
                { model: AcademicYear, as: 'academicYear', attributes: ['id', 'name', 'startDate', 'endDate', 'isCurrent'] },
                { model: AcademicClass, as: 'academicClass', attributes: ['id', 'name', 'code', 'orderIndex'] },
                {
                    model: FeeStructureItem,
                    as: 'items',
                    include: [{ model: FeeHead, as: 'feeHead', attributes: ['id', 'code', 'name', 'description'] }],
                },
                { model: FeeStructureDiscount, as: 'discounts' },
            ],
        });
        if (!structure) throw new ApiError(404, 'Fee Structure not found');
        return structure;
    }

    async createFeeStructure(data, userId) {
        return sequelize.transaction(async (t) => {
            const { items = [], discounts = [], ...structureData } = data;

            const structure = await FeeStructure.create(
                { ...structureData, createdById: userId },
                { transaction: t }
            );

            if (items.length > 0) {
                await FeeStructureItem.bulkCreate(
                    items.map((it) => ({
                        feeStructureId: structure.id,
                        feeHeadId: it.feeHeadId,
                        amount: it.amount || 0,
                        frequency: it.frequency || 'MONTHLY',
                        isEnabled: it.isEnabled ?? true,
                    })),
                    { transaction: t }
                );
            }

            if (discounts.length > 0) {
                await FeeStructureDiscount.bulkCreate(
                    discounts.map((d) => ({
                        feeStructureId: structure.id,
                        quota: d.quota,
                        discountType: d.discountType || 'PERCENTAGE',
                        discountValue: d.discountValue || 0,
                        scope: d.scope || 'ALL_HEADS',
                        applicableFeeHeadIds: d.applicableFeeHeadIds || [],
                    })),
                    { transaction: t }
                );
            }

            return FeeStructure.findByPk(structure.id, {
                include: [
                    { model: FeeStructureItem, as: 'items', include: [{ model: FeeHead, as: 'feeHead' }] },
                    { model: FeeStructureDiscount, as: 'discounts' },
                ],
                transaction: t,
            });
        });
    }

    async updateFeeStructure(id, data) {
        return sequelize.transaction(async (t) => {
            const structure = await FeeStructure.findByPk(id, { transaction: t });
            if (!structure) throw new ApiError(404, 'Fee Structure not found');

            const { items, discounts, ...updates } = data;

            if (items && Array.isArray(items)) {
                await FeeStructureItem.destroy({ where: { feeStructureId: id }, force: true, transaction: t });
                await FeeStructureItem.bulkCreate(
                    items.map((it) => ({
                        feeStructureId: id,
                        feeHeadId: it.feeHeadId,
                        amount: it.amount || 0,
                        frequency: it.frequency || 'MONTHLY',
                        isEnabled: it.isEnabled ?? true,
                    })),
                    { transaction: t }
                );
            }

            if (discounts && Array.isArray(discounts)) {
                await FeeStructureDiscount.destroy({ where: { feeStructureId: id }, force: true, transaction: t });
                await FeeStructureDiscount.bulkCreate(
                    discounts.map((d) => ({
                        feeStructureId: id,
                        quota: d.quota,
                        discountType: d.discountType || 'PERCENTAGE',
                        discountValue: d.discountValue || 0,
                        scope: d.scope || 'ALL_HEADS',
                        applicableFeeHeadIds: d.applicableFeeHeadIds || [],
                    })),
                    { transaction: t }
                );
            }

            await structure.update(updates, { transaction: t });

            return FeeStructure.findByPk(id, {
                include: [
                    { model: FeeStructureItem, as: 'items', include: [{ model: FeeHead, as: 'feeHead' }] },
                    { model: FeeStructureDiscount, as: 'discounts' },
                ],
                transaction: t,
            });
        });
    }

    async updateFeeStructureStatus(id, status, userId) {
        if (!['ACTIVE', 'INACTIVE'].includes(status)) {
            throw new ApiError(400, 'Invalid status. Must be ACTIVE or INACTIVE.');
        }

        const structure = await FeeStructure.findByPk(id);
        if (!structure) throw new ApiError(404, 'Fee Structure not found');

        await structure.update({ status, updatedById: userId });
        logger.info(`[FeeStructure] Status updated for template "${structure.name}" (${id}) to ${status} by user ${userId}`);
        return structure;
    }

    async deleteFeeStructure(id, userId) {
        const structure = await FeeStructure.findByPk(id);
        if (!structure) throw new ApiError(404, 'Fee Structure not found');

        const invoiceCount = await StudentInvoice.count({ where: { feeStructureId: id } });
        if (invoiceCount > 0) {
            throw new ApiError(
                400,
                `Cannot delete Fee Structure template because it is IN USE by ${invoiceCount} invoice(s). You can safely deactivate it instead.`
            );
        }

        logger.info(`[FeeStructure] Template "${structure.name}" (${id}) deleted by user ${userId}`);
        await structure.destroy();
        return { message: 'Fee structure deleted successfully' };
    }
}

export default new FeeMasterService();

