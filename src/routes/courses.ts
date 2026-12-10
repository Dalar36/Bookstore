import {apiError} from '../http';
import {getCourseBooks, listCourses} from '../services/courses';

const json = (body: unknown) => Response.json(body, {headers: {'Cache-Control': 'no-store'}});

export const handleCourses = async (env: Env) => json({courses: await listCourses(env.DB)});
export async function handleCourseBooks(rawId: string, env: Env): Promise<Response> {
  const result = await getCourseBooks(env.DB, rawId);
  return result ? json(result) : apiError(404, 'NOT_FOUND', 'Course not found.');
}
