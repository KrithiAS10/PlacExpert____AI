import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getLearningStreak, getWorkedDayCount } from '@/lib/learning-streak';

export async function POST(req: Request) {
  try {
    const { taskId, status } = await req.json();
    
    if (!taskId || !status) {
      return NextResponse.json({ error: "Missing taskId or status" }, { status: 400 });
    }

    // Find the task and owning user before changing its status.
    const taskWithUser = await prisma.task.findUnique({
      where: { id: taskId },
      include: {
        phase: {
          include: {
            roadmap: {
              include: {
                user: true
              }
            }
          }
        }
      }
    });

    const user = taskWithUser?.phase?.roadmap?.user;

    const updatedTask = await prisma.task.update({ where: { id: taskId }, data: { status } });
    
    if (user) {
      if (status === "COMPLETED" && taskWithUser?.status !== "COMPLETED") {
        await prisma.activity.create({
          data: {
            userId: user.id,
            action: "Completed roadmap task",
            status: "SUCCESS",
          },
        });
      }
      // Find all tasks for this user's roadmap
      const allTasks = await prisma.task.findMany({
        where: {
          phase: {
            roadmap: {
              userId: user.id
            }
          }
        },
        include: {
          phase: true
        }
      });

      // Recalculate streak and readiness score based on actual task performance
      const totalTasksCount = allTasks.length;
      const completedTasks = allTasks.filter(t => t.status === "COMPLETED");
      const completedTasksCount = completedTasks.length;

      // A streak is based on real learning activity on consecutive calendar
      // days, not on the scheduled position of completed tasks.
      const learningActivity = await prisma.solvedProblem.findMany({
        where: { userId: user.id },
        select: { solvedAt: true }
      });
      const completedTaskActivity = await prisma.activity.findMany({
        where: { userId: user.id, action: "Completed roadmap task" },
        select: { timestamp: true },
      });
      const { streak: streakCount } = getLearningStreak(
        [...learningActivity.map((activity) => activity.solvedAt), ...completedTaskActivity.map((activity) => activity.timestamp)]
      );

      // Base readiness score from profiling level
      const rawReadiness = user.readinessLevel || "Just Starting";
      let baselineScore = 2.0;
      if (rawReadiness === "Learning Basics") baselineScore = 4.2;
      else if (rawReadiness === "Actively Practicing") baselineScore = 6.5;
      else if (rawReadiness === "Ready for Interviews") baselineScore = 8.8;

      // Dynamic performance boost: ratio of completed tasks scaled to 10.0 max score
      const progressBoost = totalTasksCount > 0 
        ? (completedTasksCount / totalTasksCount) * (10.0 - baselineScore) 
        : 0;

      const taskReadinessScore = completedTasksCount === 0
        ? baselineScore 
        : Math.min(10.0, Number((baselineScore + progressBoost).toFixed(1)));
      const newReadinessScore = Math.max(user.readinessScore, taskReadinessScore);

      const roadmapCreatedAt = taskWithUser?.phase?.roadmap?.createdAt;
      const totalDays = allTasks.length > 0 ? Math.max(...allTasks.map((task) => task.day)) : 1;
      const workedDays = roadmapCreatedAt
        ? getWorkedDayCount(
            [...learningActivity.map((activity) => activity.solvedAt), ...completedTaskActivity.map((activity) => activity.timestamp)],
            roadmapCreatedAt,
          )
        : 0;
      const nextDay = Math.min(totalDays, workedDays + 1);

      // Persist updated metrics
      await prisma.user.update({
        where: { id: user.id },
        data: {
          currentDay: nextDay,
          streak: streakCount,
          readinessScore: newReadinessScore
        }
      });
      
      // Save snapshot of readiness score to history
      await prisma.analytics.create({
        data: {
          userId: user.id,
          metric: "Readiness",
          value: newReadinessScore
        }
      });
    }

    return NextResponse.json({ success: true, task: updatedTask });
  } catch (err: any) {
    console.error("Failed to update task:", err);
    return NextResponse.json({ error: err.message || "Failed to update task" }, { status: 500 });
  }
}
