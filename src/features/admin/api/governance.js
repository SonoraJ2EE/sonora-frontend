import {ApiError} from '../../../shared/api/http-client.js';
export const accessRoles={OWNER:'Quản trị toàn quyền',MODERATOR:'Kiểm duyệt viên',SUPPORT:'Hỗ trợ khách hàng',NONE:'Không có quyền quản trị'};
export const roleCapabilities={
    OWNER:['overview.read','song.review','artist.review','user.read','user.manage','case.review','appeal.review','billing.read','billing.reconcile','audit.read','access.manage'],
    MODERATOR:['overview.read','song.review','artist.review','case.review','appeal.review','audit.read'],
    SUPPORT:['overview.read','user.read','case.review','billing.read','billing.reconcile','audit.read'],NONE:[]
};
export function governance(state){state.adminGovernance={members:[],locks:{},userVersions:{},audit:[],reconciliations:{},...state.adminGovernance};return state.adminGovernance;}
export function effectiveAccess(state,user){const entry=governance(state).members.find(row=>row.userId===user?.id);return user?.role==='ADMIN'&&!user.locked?(entry?.accessRole||'OWNER'):'NONE';}
export function requireCapability(state,capability){const user=state.users.find(row=>row.id===state.sessionId&&!row.locked);if(!user)throw new ApiError('Vui lòng đăng nhập để tiếp tục.',401);if(!roleCapabilities[effectiveAccess(state,user)].includes(capability))throw new ApiError('Bạn không có quyền thực hiện thao tác này.',403);return user;}
export function audit(state,actor,{action,targetType,targetId,targetLabel,reason,before={},after={}}){const data=governance(state);const row={id:`audit-${crypto.randomUUID()}`,actorId:actor.id,actorName:actor.fullName,action,targetType,targetId,targetLabel:targetLabel||targetId,reason:reason||'',before:structuredClone(before),after:structuredClone(after),createdAt:new Date().toISOString()};data.audit.unshift(row);return row;}
export function applyExpiredLocks(state){const data=state.adminGovernance;if(!data)return state;for(const user of state.users){const lock=data.locks?.[user.id];if(user.locked&&lock?.until&&Date.parse(lock.until)<=Date.now())user.locked=false;}return state;}
