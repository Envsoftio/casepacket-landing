ALTER TABLE ai_reporting_model_attempt ADD COLUMN prompt_tokens integer;
--> statement-breakpoint
ALTER TABLE ai_reporting_model_attempt ADD COLUMN generated_tokens integer
  CHECK (
    (prompt_tokens IS NULL AND generated_tokens IS NULL) OR
    (typeof(prompt_tokens) = 'integer' AND prompt_tokens BETWEEN 0 AND 100000000 AND
     typeof(generated_tokens) = 'integer' AND generated_tokens BETWEEN 0 AND 100000000 AND
     inference_ms IS NOT NULL)
  );
