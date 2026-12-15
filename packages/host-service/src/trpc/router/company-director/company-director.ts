import { z } from "zod";
import { protectedProcedure, queryProcedure, router } from "../../index";
import {
	applyDirectorPlan,
	dismissDirectorPlan,
	getCompanyDirector,
	getCompanyOverview,
	getDirectorPlan,
	getOrCreateCompanyDirector,
	undoDirectorPlan,
} from "./company-director-service";
import { getSchedule, scheduleInput, setSchedule } from "./schedule";
import {
	changeGoal,
	goalHistory,
	goalInput,
	myRequests,
	requestInput,
	submitRequest,
	watchBoard,
} from "./watch";

const planInput = z.object({ planId: z.string().min(1) });

export const companyDirectorRouter = router({
	get: queryProcedure.query(({ ctx }) => getCompanyDirector(ctx)),
	getOrCreate: protectedProcedure
		.input(
			z
				.object({
					agent: z.string().min(1).optional(),
					title: z.string().trim().min(1).optional(),
				})
				.optional(),
		)
		.mutation(({ ctx, input }) => getOrCreateCompanyDirector(ctx, input ?? {})),
	overview: queryProcedure.query(({ ctx }) =>
		getCompanyOverview(ctx, { allAttention: true }),
	),
	request: protectedProcedure
		.input(requestInput.extend({ sessionId: z.string().min(1) }))
		.mutation(({ ctx, input: { sessionId, ...request } }) =>
			submitRequest(ctx, sessionId, request),
		),
	requests: queryProcedure
		.input(z.object({ sessionId: z.string().min(1) }))
		.query(({ ctx, input }) => myRequests(ctx, input.sessionId, {})),
	schedule: queryProcedure.query(({ ctx }) => getSchedule(ctx)),
	setSchedule: protectedProcedure
		.input(scheduleInput)
		.mutation(({ ctx, input }) => setSchedule(ctx, input)),
	board: queryProcedure.query(({ ctx }) => watchBoard(ctx)),
	goalHistory: queryProcedure
		.input(z.object({ id: z.string().min(1) }))
		.query(({ ctx, input }) => goalHistory(ctx, input.id)),
	changeGoal: protectedProcedure
		.input(goalInput)
		.mutation(({ ctx, input }) => changeGoal(ctx, input)),
	getPlan: queryProcedure
		.input(planInput)
		.query(({ ctx, input }) => getDirectorPlan(ctx, input.planId)),
	applyPlan: protectedProcedure
		.input(planInput)
		.mutation(({ ctx, input }) => applyDirectorPlan(ctx, input.planId)),
	dismissPlan: protectedProcedure
		.input(planInput)
		.mutation(({ ctx, input }) => dismissDirectorPlan(ctx, input.planId)),
	undoPlan: protectedProcedure
		.input(planInput)
		.mutation(({ ctx, input }) => undoDirectorPlan(ctx, input.planId)),
});
